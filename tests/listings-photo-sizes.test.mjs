// Card-size photos: which address a card asks for, and what it falls back to
// (src/lib/photoSizes.js), plus the places that must use it.
//   npm run test:listings
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CARD_SIDE, cardSources, cardUrl, extensionOf, hasCardCopy, photoNames } from '../src/lib/photoSizes.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const BASE = 'https://abc.supabase.co/storage/v1/object/public/listing-photos/u1/l1/'

test('a card-size copy is about 800 pixels', () => {
  assert.equal(CARD_SIDE, 800)
})

test('names: a photo with a copy is "-full", its copy is "-card.jpg", and one without keeps the old name', () => {
  assert.deepEqual(photoNames(1766000000000, 0, 'jpg', true), { full: '1766000000000-0-full.jpg', card: '1766000000000-0-card.jpg' })
  assert.deepEqual(photoNames(1766000000000, 3, 'PNG', true), { full: '1766000000000-3-full.png', card: '1766000000000-3-card.jpg' })
  assert.deepEqual(photoNames(1766000000000, 0, 'jpg', false), { full: '1766000000000-0.jpg', card: null })
  assert.deepEqual(photoNames(5, 1, 'heic', false), { full: '5-1.heic', card: null })
  // Nothing odd can get into a file name.
  assert.deepEqual(photoNames(5, 1, '../x y', false), { full: '5-1.jpg', card: null })
})

test('extensionOf reads the ending, lower case, and falls back to jpg', () => {
  assert.equal(extensionOf('IMG_0042.HEIC'), 'heic')
  assert.equal(extensionOf('a.b.webp'), 'webp')
  assert.equal(extensionOf('photo'), 'jpg')
  assert.equal(extensionOf(''), 'jpg')
  assert.equal(extensionOf(null), 'jpg')
})

test('a card asks for the copy of a "-full" photo in the Cuna bucket', () => {
  assert.equal(hasCardCopy(BASE + '1766000000000-0-full.jpg'), true)
  assert.equal(cardUrl(BASE + '1766000000000-0-full.jpg'), BASE + '1766000000000-0-card.jpg')
  // The copy is always a JPEG, whatever the photo is.
  assert.equal(cardUrl(BASE + '1766000000000-2-full.png'), BASE + '1766000000000-2-card.jpg')
  assert.equal(cardUrl(BASE + '1766000000000-2-full.HEIC'), BASE + '1766000000000-2-card.jpg')
  // Anything after ? or # is carried along.
  assert.equal(cardUrl(BASE + '1-0-full.jpg?v=2'), BASE + '1-0-card.jpg?v=2')
  // A local Supabase too.
  assert.equal(cardUrl('http://localhost:54321/storage/v1/object/public/listing-photos/u/l/1-0-full.jpg'), 'http://localhost:54321/storage/v1/object/public/listing-photos/u/l/1-0-card.jpg')
})

test('a photo uploaded before this change is asked for exactly as it is', () => {
  for (const url of [
    BASE + '1700000000000-0.jpg',
    BASE + '1700000000000-0.png',
    BASE + 'floorplans/1700000000000-0.jpg',
    BASE + '1700000000000-0-card.jpg',          // a copy has no copy
    BASE + 'full.jpg',
    BASE + '1-0-fuller.jpg',
  ]) {
    assert.equal(hasCardCopy(url), false, url)
    assert.equal(cardUrl(url), url)
    assert.deepEqual(cardSources(url), { src: url, fallback: null })
  }
})

test('a link to another site (bulk upload) is never rewritten, even if it looks alike', () => {
  for (const url of [
    'https://photos.example.com/homes/12-full.jpg',
    'https://cdn.example.com/listing-photos/a/b/1-0-full.jpg',
    'https://abc.supabase.co/storage/v1/object/public/avatars/u/1-0-full.jpg',
    'https://abc.supabase.co/storage/v1/object/sign/listing-photos/u/l/1-0-full.jpg',
  ]) {
    assert.equal(hasCardCopy(url), false, url)
    assert.equal(cardUrl(url), url)
  }
  // "-full" in a folder name or in the query is not the file's name.
  assert.equal(hasCardCopy(BASE + 'x-full.jpg/1-0.jpg'), false)
  assert.equal(hasCardCopy(BASE + '1-0.jpg?name=a-full.jpg'), false)
})

test('the fallback: the copy first, then the photo itself, then nothing', () => {
  assert.deepEqual(cardSources(BASE + '1-0-full.jpg'), { src: BASE + '1-0-card.jpg', fallback: BASE + '1-0-full.jpg' })
  assert.deepEqual(cardSources('  ' + BASE + '1-0-full.jpg  '), { src: BASE + '1-0-card.jpg', fallback: BASE + '1-0-full.jpg' })
  assert.deepEqual(cardSources(''), { src: '', fallback: null })
  assert.deepEqual(cardSources(null), { src: '', fallback: null })
  assert.deepEqual(cardSources(undefined), { src: '', fallback: null })
  assert.equal(cardUrl(null), '')
  assert.equal(cardUrl(42), '')
})

// ---- The places that draw a small picture of a home ----

test('the listing card asks for card-size photos; the listing page keeps the large ones', () => {
  const card = read('src/components/listing/ListingCard.jsx')
  assert.match(card, /<PhotoCarousel[^>]*\bsmall\b/)
  const gallery = read('src/components/listing/detail/Gallery.jsx')
  assert.doesNotMatch(gallery, /<PhotoCarousel[^>]*\bsmall\b/, 'the big photo on the listing page is the large file')
  // Its thumbnails and side photos are small pictures.
  assert.equal((gallery.match(/<CardPhoto /g) || []).length, 2)
  // The full-screen viewer still shows the photo itself.
  assert.match(gallery, /<img src=\{src\} alt=\{`\$\{alt\}, \$\{noun\}/)
})

test('the carousel: copy first, the photo itself on error, then the quiet tile', () => {
  const src = read('src/components/listing/PhotoCarousel.jsx')
  assert.match(src, /small && !large\.has\(i\) \? cardSources\(src\)\.src : src/)
  assert.match(src, /if \(small && !large\.has\(i\) && cardSources\(src\)\.fallback\) setLarge\(add\(i\)\)\s*\n\s*else setFailed\(add\(i\)\)/)
  assert.match(src, /Photo unavailable/)
})

test('the carousel loads the first photo only until the person swipes or reaches for an arrow', () => {
  const src = read('src/components/listing/PhotoCarousel.jsx')
  assert.match(src, /const near = \(i\) => i === 0 \|\| \(moved && i <= reach \+ 1\) \|\| i <= reach/)
  assert.match(src, /scrollLeft > 0\) setMoved\(true\)/)
  assert.equal((src.match(/onPointerEnter=\{reachFor\} onFocus=\{reachFor\}/g) || []).length, 2)
  // A different home in the same slot starts over.
  assert.match(src, /setLarge\(new Set\(\)\); setMoved\(false\)/)
})

test('only the first photo of an eager carousel is eager and high priority; every other one is lazy', () => {
  const src = read('src/components/listing/PhotoCarousel.jsx')
  assert.match(src, /eager && i === 0 \? \{ loading: 'eager', fetchpriority: 'high' \} : \{ loading: 'lazy' \}/)
  assert.match(src, /decoding="async"/)
  assert.match(src, /small \? \{ width: 800, height: 600 \} : null/)
  // The feed marks its first card only.
  assert.match(read('src/pages/Feed.jsx'), /eager=\{i === 0\}/)
  // The card's photo box has a fixed shape, so nothing jumps when a photo arrives.
  assert.match(read('src/listings.css'), /\.ls-photos \{[^}]*aspect-ratio: 4 \/ 3/)
})

test('CardPhoto: lazy, async, and never a broken image', () => {
  const src = read('src/components/listing/CardPhoto.jsx')
  assert.match(src, /loading = 'lazy'/)
  assert.match(src, /decoding="async"/)
  assert.match(src, /tried === 0 \? sources\.src : tried === 1 \? sources\.fallback : null/)
  assert.match(src, /if \(!now\) return fallback/)
})

test('the inbox and the old assistant panel use CardPhoto, not a bare <img> of the large photo', () => {
  // The list (the page) and the open conversation (inbox/Thread.jsx).
  const inbox = read('src/pages/Inbox.jsx') + read('src/components/inbox/Thread.jsx')
  assert.equal((inbox.match(/<CardPhoto src=\{c(onv)?\.photo\}/g) || []).length, 2)
  assert.doesNotMatch(inbox, /<img src=\{c(onv)?\.photo\}/)
  const panel = read('src/components/AssistantPanel.jsx')
  assert.match(panel, /<CardPhoto src=\{l\.photos\[0\]\}/)
  assert.doesNotMatch(panel, /<img src=\{l\.photos\[0\]\}/)
})
