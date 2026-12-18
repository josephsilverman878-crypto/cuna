// A new photo is stored twice: itself, and a card-size copy next to it
// (src/lib/photoUpload.js, cardCopy in src/lib/photoResize.js). Fake browser,
// fake storage: nothing is uploaded.
//   npm run test:posting
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cardCopy } from '../src/lib/photoResize.js'
import { PHOTO_BUCKET, uploadListingImages } from '../src/lib/photoUpload.js'
import { CARD_QUALITY, CARD_SIDE, PHOTO_CACHE_SECONDS, cardUrl } from '../src/lib/photoSizes.js'
import { listOwnFiles, removeOwnFiles } from '../src/lib/deleteAccount.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const ME = '11111111-1111-4111-8111-111111111111'
const fileOf = (name, type, size) => new File([new Uint8Array(size)], name, { type, lastModified: 1 })
function fakes({ width, height, outSize = 1000, fail = null, outType = 'image/jpeg' }) {
  const calls = { drawn: null, closed: 0 }
  return {
    calls,
    open: async () => { if (fail === 'open') throw new Error('cannot decode'); return { width, height, source: {}, close: () => { calls.closed++ } } },
    draw: async (_s, w, h, quality) => {
      if (fail === 'draw') throw new Error('canvas too large')
      calls.drawn = { w, h, quality }
      return fail === 'blob' ? null : new Blob([new Uint8Array(outSize)], { type: outType })
    },
  }
}

// ---- cardCopy ----

test('cardCopy: a 2000 pixel photo becomes an 800 pixel JPEG of the same shape', async () => {
  const f = fakes({ width: 2000, height: 1500, outSize: 90_000 })
  const out = await cardCopy(fileOf('kitchen.jpg', 'image/jpeg', 600_000), f)
  assert.deepEqual(f.calls.drawn, { w: CARD_SIDE, h: 600, quality: CARD_QUALITY })
  assert.equal(out.type, 'image/jpeg')
  assert.equal(out.size, 90_000)
  assert.equal(out.name, 'kitchen.jpg')
  assert.equal(f.calls.closed, 1)
  const tall = fakes({ width: 1500, height: 2000 })
  await cardCopy(fileOf('hall.png', 'image/png', 600_000), tall)
  assert.deepEqual(tall.calls.drawn, { w: 600, h: 800, quality: CARD_QUALITY })
})

test('cardCopy: no copy when the photo already fits a card, cannot be opened, or would not be lighter', async () => {
  const fits = fakes({ width: 800, height: 600 })
  assert.equal(await cardCopy(fileOf('a.jpg', 'image/jpeg', 50_000), fits), null)
  assert.equal(fits.calls.drawn, null, 'nothing is drawn for a photo that already fits')
  assert.equal(fits.calls.closed, 1)
  assert.equal(await cardCopy(fileOf('a.heic', 'image/heic', 50_000), fakes({ width: 0, height: 0, fail: 'open' })), null)
  assert.equal(await cardCopy(fileOf('a.jpg', 'image/jpeg', 50_000), fakes({ width: 4000, height: 3000, fail: 'draw' })), null)
  assert.equal(await cardCopy(fileOf('a.jpg', 'image/jpeg', 50_000), fakes({ width: 4000, height: 3000, fail: 'blob' })), null)
  assert.equal(await cardCopy(fileOf('a.jpg', 'image/jpeg', 50_000), fakes({ width: 4000, height: 3000, outType: 'image/png' })), null)
  assert.equal(await cardCopy(fileOf('a.jpg', 'image/jpeg', 50_000), fakes({ width: 4000, height: 3000, outSize: 0 })), null)
  assert.equal(await cardCopy(fileOf('a.jpg', 'image/jpeg', 900), fakes({ width: 4000, height: 3000, outSize: 1000 })), null)
})

// ---- the upload ----

// Storage that keeps files in memory and writes down every call.
function fakeStorage({ refuse = () => null } = {}) {
  const files = new Map()
  const calls = []
  const bucketOf = (bucket) => ({
    async upload(path, file, options) {
      calls.push({ op: 'upload', bucket, path, options, size: file.size, type: file.type })
      const error = refuse(path)
      if (error === 'throw') throw new Error('network')
      if (error) return { data: null, error }
      if (files.has(path)) return { data: null, error: { message: 'exists' } }
      files.set(path, file)
      return { data: { path }, error: null }
    },
    async remove(paths) { calls.push({ op: 'remove', bucket, paths }); for (const p of paths) files.delete(p); return { data: paths.map(name => ({ name })), error: null } },
    getPublicUrl: (path) => ({ data: { publicUrl: `https://abc.supabase.co/storage/v1/object/public/${bucket}/${path}` } }),
    async list(folder, opts = {}) {
      const prefix = folder + '/'
      const seen = new Map()
      for (const path of files.keys()) {
        if (!path.startsWith(prefix)) continue
        const rest = path.slice(prefix.length)
        const slash = rest.indexOf('/')
        if (slash === -1) seen.set(rest, { name: rest, id: 'obj-' + path })
        else if (!seen.has(rest.slice(0, slash))) seen.set(rest.slice(0, slash), { name: rest.slice(0, slash), id: null })
      }
      const rows = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name))
      return { data: rows.slice(opts.offset || 0, (opts.offset || 0) + (opts.limit || 100)), error: null }
    },
  })
  return { files, calls, from: bucketOf }
}
const small = async () => fileOf('x.jpg', 'image/jpeg', 80_000)
const items = (n) => Array.from({ length: n }, (_, i) => ({ file: fileOf(`p${i}.jpg`, 'image/jpeg', 500_000) }))
const up = (storage, over = {}) => uploadListingImages({ storage, userId: ME, listingId: 'L1', items: items(2), withCards: true, makeCard: small, now: () => 1766000000000, ...over })

test('a new photo is stored as two files in the poster\'s own folder, and the listing keeps the large one', async () => {
  const storage = fakeStorage()
  const progress = []
  const urls = await up(storage, { onProgress: (i, n) => progress.push(`${i}/${n}`) })
  assert.deepEqual([...storage.files.keys()], [
    `${ME}/L1/1766000000000-0-card.jpg`, `${ME}/L1/1766000000000-0-full.jpg`,
    `${ME}/L1/1766000000000-1-card.jpg`, `${ME}/L1/1766000000000-1-full.jpg`,
  ])
  assert.deepEqual(urls, [
    `https://abc.supabase.co/storage/v1/object/public/listing-photos/${ME}/L1/1766000000000-0-full.jpg`,
    `https://abc.supabase.co/storage/v1/object/public/listing-photos/${ME}/L1/1766000000000-1-full.jpg`,
  ])
  // What a card asks for is a file that is really there.
  for (const url of urls) assert.ok(storage.files.has(cardUrl(url).split('/listing-photos/')[1]))
  assert.equal(storage.files.get(`${ME}/L1/1766000000000-0-card.jpg`).size, 80_000)
  assert.equal(storage.files.get(`${ME}/L1/1766000000000-0-full.jpg`).size, 500_000)
  assert.deepEqual(progress, ['0/2', '1/2'])
  // Every write: this bucket, the poster's folder first, never an overwrite, kept a year.
  const uploads = storage.calls.filter(c => c.op === 'upload')
  assert.equal(uploads.length, 4)
  for (const c of uploads) {
    assert.equal(c.bucket, PHOTO_BUCKET)
    assert.ok(c.path.startsWith(ME + '/'), c.path)
    assert.equal(c.options.upsert, false)
    assert.equal(c.options.cacheControl, PHOTO_CACHE_SECONDS)
  }
  assert.equal(PHOTO_CACHE_SECONDS, '31536000')
  assert.equal(storage.calls.filter(c => c.op === 'remove').length, 0)
})

test('the copy goes up before the photo, so a "-full" name always has its copy', async () => {
  const storage = fakeStorage()
  await up(storage, { items: items(1) })
  assert.deepEqual(storage.calls.map(c => c.path), [`${ME}/L1/1766000000000-0-card.jpg`, `${ME}/L1/1766000000000-0-full.jpg`])
})

test('no copy could be made: the photo goes up alone under the old name', async () => {
  for (const makeCard of [async () => null, async () => { throw new Error('boom') }]) {
    const storage = fakeStorage()
    const urls = await up(storage, { makeCard, items: items(1) })
    assert.deepEqual([...storage.files.keys()], [`${ME}/L1/1766000000000-0.jpg`])
    assert.equal(cardUrl(urls[0]), urls[0], 'a card asks for the photo itself')
  }
})

test('the copy was refused by storage: the photo still goes up, under the old name', async () => {
  for (const answer of [{ message: 'too big' }, 'throw']) {
    const storage = fakeStorage({ refuse: path => (path.endsWith('-card.jpg') ? answer : null) })
    const urls = await up(storage, { items: items(1) })
    assert.deepEqual([...storage.files.keys()], [`${ME}/L1/1766000000000-0.jpg`])
    assert.equal(urls.length, 1)
    assert.equal(cardUrl(urls[0]), urls[0])
  }
})

test('the photo itself was refused: the error is thrown as before and its copy is not left behind', async () => {
  const refusal = { message: 'new row violates row-level security policy' }
  const storage = fakeStorage({ refuse: path => (path.endsWith('-full.jpg') ? refusal : null) })
  await assert.rejects(() => up(storage, { items: items(1) }), err => err === refusal)
  assert.equal(storage.files.size, 0)
  assert.deepEqual(storage.calls.at(-1), { op: 'remove', bucket: PHOTO_BUCKET, paths: [`${ME}/L1/1766000000000-0-card.jpg`] })
  const thrown = fakeStorage({ refuse: path => (path.endsWith('-full.jpg') ? 'throw' : null) })
  await assert.rejects(() => up(thrown, { items: items(1) }), /network/)
  assert.equal(thrown.files.size, 0)
})

test('floor plans are stored once, under floorplans/, with the old name', async () => {
  const storage = fakeStorage()
  let made = 0
  const urls = await up(storage, { folder: 'floorplans/', withCards: false, makeCard: async () => { made++; return small() } })
  assert.equal(made, 0)
  assert.deepEqual([...storage.files.keys()], [`${ME}/L1/floorplans/1766000000000-0.jpg`, `${ME}/L1/floorplans/1766000000000-1.jpg`])
  assert.equal(urls.every(u => cardUrl(u) === u), true)
})

test('a file with an odd name still gets a safe one', async () => {
  const storage = fakeStorage()
  await up(storage, { withCards: false, items: [{ file: fileOf('IMG_0042.HEIC', 'image/heic', 10) }, { file: fileOf('noext', '', 10) }] })
  assert.deepEqual([...storage.files.keys()], [`${ME}/L1/1766000000000-0.heic`, `${ME}/L1/1766000000000-1.jpg`])
})

test('nothing to upload: no call at all', async () => {
  const storage = fakeStorage()
  assert.deepEqual(await up(storage, { items: [] }), [])
  assert.equal(storage.calls.length, 0)
})

// ---- deleting ----

test('"Delete my account" finds and removes the copies with no change to its code', async () => {
  const storage = fakeStorage()
  await up(storage)
  await up(storage, { folder: 'floorplans/', withCards: false, items: items(1) })
  // deleteAccount.js looks in two buckets; this fake keeps one set of files,
  // so only the photo bucket is asked here.
  const found = await listOwnFiles(storage, 'listing-photos', ME)
  assert.equal(found.error, null)
  assert.equal(found.files.length, 5)
  assert.equal(found.files.filter(f => f.endsWith('-card.jpg')).length, 2)
  const out = await removeOwnFiles({ from: (b) => (b === 'listing-photos' ? storage.from(b) : { list: async () => ({ data: [], error: null }), remove: async () => ({ data: [], error: null }) }) }, ME)
  assert.deepEqual({ removed: out.removed, left: out.left, error: out.error }, { removed: 5, left: 0, error: null })
  assert.equal(storage.files.size, 0)
})

test('the two posting forms upload through the one function, and nothing else writes to the bucket', () => {
  for (const page of ['src/pages/PostListing.jsx', 'src/pages/EditListing.jsx']) {
    const src = read(page)
    assert.match(src, /uploadListingImages\(\{/)
    assert.match(src, /withCards: folder === ''/)
    assert.doesNotMatch(src, /storage\s*\.from\(/, page + ' no longer talks to storage itself')
  }
  // The copy is found by its name alone: no new column, no new table.
  assert.doesNotMatch(read('src/lib/photoUpload.js'), /\.from\('(?!listing-photos)/)
  // Account deletion still lists the folder; it was not taught about copies.
  assert.doesNotMatch(read('src/lib/deleteAccount.js'), /-card|photoSizes/)
})
