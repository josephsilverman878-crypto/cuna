// Photos are made smaller before upload, and the poster picks the cover
// (src/lib/photoResize.js). The browser half is replaced by small fakes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JPEG_QUALITY, MAX_SIDE, fitWithin, jpegName, keepOriginal, moveToFront, orderPhotos, resizePhoto, resizePhotos } from '../src/lib/photoResize.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const fileOf = (name, type, size) => new File([new Uint8Array(size)], name, { type, lastModified: 1 })
const jpegBlob = (size) => new Blob([new Uint8Array(size)], { type: 'image/jpeg' })
// A fake browser: `open` reports a size, `draw` records what it was asked for.
function fakes({ width, height, outSize = 1000, fail = null, outType = 'image/jpeg' }) {
  const calls = { drawn: null, closed: 0 }
  return {
    calls,
    open: async () => { if (fail === 'open') throw new Error('cannot decode'); return { width, height, source: {}, close: () => { calls.closed++ } } },
    draw: async (_source, w, h, quality) => {
      if (fail === 'draw') throw new Error('canvas too large')
      calls.drawn = { w, h, quality }
      return fail === 'blob' ? null : new Blob([new Uint8Array(outSize)], { type: outType })
    },
  }
}

test('the longest side comes down to about 2000 and the shape is kept', () => {
  assert.equal(MAX_SIDE, 2000)
  assert.deepEqual(fitWithin(4032, 3024), { width: 2000, height: 1500, scaled: true })
  assert.deepEqual(fitWithin(3024, 4032), { width: 1500, height: 2000, scaled: true })
  assert.deepEqual(fitWithin(6000, 6000), { width: 2000, height: 2000, scaled: true })
  assert.deepEqual(fitWithin(8000, 100), { width: 2000, height: 25, scaled: true })
  assert.deepEqual(fitWithin(20000, 1), { width: 2000, height: 1, scaled: true }, 'never a zero-pixel side')
})

test('a photo is never made bigger', () => {
  assert.deepEqual(fitWithin(1200, 800), { width: 1200, height: 800, scaled: false })
  assert.deepEqual(fitWithin(2000, 1500), { width: 2000, height: 1500, scaled: false })
  assert.deepEqual(fitWithin(1, 1), { width: 1, height: 1, scaled: false })
})

test('the new file is a .jpg whatever came in', () => {
  assert.equal(jpegName('IMG_0042.HEIC'), 'IMG_0042.jpg')
  assert.equal(jpegName('living room.final.png'), 'living room.final.jpg')
  assert.equal(jpegName('photo'), 'photo.jpg')
  assert.equal(jpegName(''), 'photo.jpg')
  assert.equal(jpegName('.png'), 'photo.jpg')
})

test('when to keep the original instead of the re-saved copy', () => {
  assert.equal(keepOriginal({ type: 'image/jpeg', size: 500 }, false, 600), true, 'already fits and got heavier')
  assert.equal(keepOriginal({ type: 'image/jpeg', size: 500 }, false, 400), false, 'already fits but got lighter')
  assert.equal(keepOriginal({ type: 'image/jpeg', size: 500 }, true, 600), false, 'made smaller: always the new one')
  assert.equal(keepOriginal({ type: 'image/heic', size: 500 }, false, 600), false, 'a JPEG every browser can show beats a HEIC')
  assert.equal(keepOriginal({ type: 'image/png', size: 500 }, false, 0), true, 'nothing came out')
})

test('a phone photo comes out as a smaller JPEG, the right way up', async () => {
  const f = fakes({ width: 4032, height: 3024, outSize: 900 })
  const out = await resizePhoto(fileOf('IMG_1.HEIC', 'image/heic', 5000), f)
  assert.deepEqual(f.calls.drawn, { w: 2000, h: 1500, quality: JPEG_QUALITY })
  assert.equal(out.name, 'IMG_1.jpg')
  assert.equal(out.type, 'image/jpeg')
  assert.equal(out.size, 900)
  assert.equal(f.calls.closed, 1, 'the decoded picture is released')
  // Orientation: the browser is asked to apply the camera's rotation.
  assert.match(read('src/lib/photoResize.js'), /imageOrientation: 'from-image'/)
  assert.ok(JPEG_QUALITY >= 0.75 && JPEG_QUALITY <= 0.9)
})

test('a file the browser cannot open is uploaded as it is', async () => {
  const original = fileOf('IMG_2.HEIC', 'image/heic', 5000)
  assert.equal(await resizePhoto(original, fakes({ width: 0, height: 0, fail: 'open' })), original)
  assert.equal(await resizePhoto(original, fakes({ width: 4000, height: 3000, fail: 'draw' })), original)
  assert.equal(await resizePhoto(original, fakes({ width: 4000, height: 3000, fail: 'blob' })), original)
  assert.equal(await resizePhoto(original, fakes({ width: 0, height: 0 })), original, 'a picture with no size')
  assert.equal(await resizePhoto(original, fakes({ width: 4000, height: 3000, outType: 'image/png' })), original, 'the browser did not make a JPEG')
})

test('a small JPEG that would only get heavier is left alone', async () => {
  const original = fileOf('small.jpg', 'image/jpeg', 300)
  const f = fakes({ width: 1200, height: 800, outSize: 400 })
  assert.equal(await resizePhoto(original, f), original)
  assert.deepEqual(f.calls.drawn, { w: 1200, h: 800, quality: JPEG_QUALITY }, 'and it was not drawn bigger')
})

test('several photos are done one at a time, in order, with progress', async () => {
  const seen = []
  const f = fakes({ width: 4000, height: 3000 })
  const files = [fileOf('a.jpg', 'image/jpeg', 5000), fileOf('b.jpg', 'image/jpeg', 5000), fileOf('c.png', 'image/png', 5000)]
  const out = await resizePhotos(files, { ...f, onProgress: (i, n) => seen.push(`${i + 1}/${n}`) })
  assert.deepEqual(out.map(o => o.name), ['a.jpg', 'b.jpg', 'c.jpg'])
  assert.deepEqual(seen, ['1/3', '2/3', '3/3'])
  assert.deepEqual(await resizePhotos([], f), [])
  assert.deepEqual(await resizePhotos(null, f), [])
})

test('the cover is the first photo, and any photo can be moved there', () => {
  assert.deepEqual(moveToFront(['a', 'b', 'c'], 2), ['c', 'a', 'b'])
  assert.deepEqual(moveToFront(['a', 'b', 'c'], 1), ['b', 'a', 'c'])
  const same = ['a', 'b']
  assert.equal(moveToFront(same, 0), same)
  assert.equal(moveToFront(same, 9), same)
  // Edit listing: saved photos first, unless a new one was made the cover.
  assert.deepEqual(orderPhotos(['s1', 's2'], ['n1', 'n2']), ['s1', 's2', 'n1', 'n2'])
  assert.deepEqual(orderPhotos(['s1', 's2'], ['n1', 'n2'], true), ['n1', 's1', 's2', 'n2'])
  assert.deepEqual(orderPhotos(['s1'], [], true), ['s1'])
  assert.deepEqual(orderPhotos([], ['n1', 'n2'], true), ['n1', 'n2'])
})

test('both forms resize before upload and offer "Make cover" with a full-size button', () => {
  for (const f of ['src/pages/PostListing.jsx', 'src/pages/EditListing.jsx']) {
    const src = read(f)
    assert.match(src, /resizePhotos\(/, f + ' resizes')
    assert.match(src, /onMakeCover:/, f + ' offers Make cover')
  }
  assert.match(read('src/pages/EditListing.jsx'), /orderPhotos\(existingPhotos, newUrls, newFirst\)/)
  const bits = read('src/components/post/FormBits.jsx')
  assert.match(bits, />Make cover</)
  assert.match(bits, /aria-label=\{`Make \$\{it\.name\} the cover photo`\}/)
  const css = read('src/styles/pages/post.css')
  assert.match(css, /\.pl-thumb-cover, \.pl-thumb-cover-now \{[^}]*min-height: var\(--control-h\)/)
})
