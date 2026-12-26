// The two layout previews of "Post your Cuna" (/preview/post-a and
// /preview/post-b). They are review pages: this file proves they cannot save,
// send or publish anything, that they keep the real page's rules, and that
// their styles use tokens only. No network, no database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {
  EMPTY_FORM, NOTHING_SAVED, PREVIEW_POST_PATHS, SAMPLE_FORM, firstProblem, formFacts, partList, partProblems, partSummary,
  previewListing, stepForProblem, stepList, stepProblems,
} from '../src/components/preview/post/previewRules.js'
import { fieldErrors } from '../src/components/post/formHelpers.js'
import { priceText } from '../src/lib/listingTypes.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const PARTS_DIR = 'src/components/preview/post/'
const PAGES = ['src/pages/preview/PostOptionA.jsx', 'src/pages/preview/PostOptionB.jsx']
const CODE = [...PAGES, ...readdirSync(new URL('../' + PARTS_DIR, import.meta.url)).map(f => PARTS_DIR + f)]
const CSS = 'src/styles/preview/post.css'

// Code with its comments taken out, so a comment that names a thing the
// page must not do cannot hide (or fake) the real thing.
const bare = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

// ---------------------------------------------------------------------------
// Nothing is saved, sent or published
// ---------------------------------------------------------------------------
const FORBIDDEN = [
  ['the database client', /supabase/i],
  ['a network call', /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/],
  ['a call to the server', /['"`]\/api\//],
  ['a database write', /\.(insert|upsert|update|delete|rpc)\s*\(/],
  ['a database read', /\.from\s*\(\s*['"`]/],
  ['stored files', /\.storage\b|\.upload\s*\(|uploadListingImages|photoUpload/],
  ['something kept on the device', /localStorage|sessionStorage|indexedDB|document\.cookie/],
  ['the draft keeper', /listingDraft|saveDraft|savePhotoDraft/],
  ['an email or a share', /mailto:|navigator\.share|clipboard/],
]

test('no preview file writes to the database, calls the network, uploads a file or keeps anything', () => {
  assert.ok(CODE.length >= 5, 'the pages and their parts are all read')
  for (const file of CODE) {
    const src = bare(file)
    for (const [what, re] of FORBIDDEN) assert.doesNotMatch(src, re, `${file} must not touch ${what}`)
  }
})

test('no preview file imports a piece of the real page that looks something up or saves', () => {
  const BANNED = [
    'lib/supabase', 'context/AuthContext', 'lib/ai', 'lib/geocode', 'lib/photoUpload', 'lib/listingDraft', 'lib/listingRiskFacts',
    'lib/claim', 'lib/phone', 'lib/verify\'', 'LocationCheck', 'DraftDescription', 'FillFromNotes', 'ListingCheckup', 'pages/PostListing',
  ]
  for (const file of CODE) {
    const imports = bare(file).split('\n').filter(l => /^\s*(import|export)\b.*\bfrom\b/.test(l) || /^\s*\}\s*from\b/.test(l)).join('\n')
    for (const name of BANNED) assert.ok(!imports.includes(name), `${file} must not import ${name}`)
    // The two real cards that look things up over the network are stood in for.
    assert.doesNotMatch(bare(file), /<LocationCard\b|<DescriptionCard\b/, `${file} must not draw a card that calls the network`)
  }
})

test('both pages say that nothing is saved, on the final button\'s own line', () => {
  assert.equal(NOTHING_SAVED, 'This is a layout preview. Nothing is saved.')
  const parts = read(PARTS_DIR + 'PreviewParts.jsx')
  assert.match(parts, /pvp-bar-fine">\{NOTHING_SAVED\}/, 'the bar always shows the sentence')
  for (const page of PAGES) {
    const src = read(page)
    assert.match(src, /<PreviewBar\b/, `${page} uses the shared bar`)
    assert.match(src, /<PreviewNote\b/, `${page} opens with the preview note`)
    assert.match(src, /export default function PostOption[AB]\b/, `${page} exports a default component`)
    assert.doesNotMatch(src, /navigate\(/, `${page} never leaves for a saved Cuna`)
  }
})

// ---------------------------------------------------------------------------
// The real page's rules are kept
// ---------------------------------------------------------------------------
test('both pages mention the fee disclosure rule and use the real fee cards', () => {
  for (const page of PAGES) {
    const src = read(page)
    assert.match(src, /FARE Act/, `${page} names the FARE Act`)
    assert.match(src, /never charged a broker fee/, `${page} says the renter pays no broker fee`)
    assert.match(src, /<RentCostsCards\b/, `${page} draws the real fee cards`)
  }
  // No field for a broker fee paid by the renter, anywhere.
  for (const file of CODE) assert.doesNotMatch(read(file), /broker_fee|brokerFee/, `${file} has no broker fee field`)
})

test('both pages keep the fair housing check, the required fields and verified-before-publish', () => {
  for (const page of PAGES) {
    const src = read(page)
    assert.match(src, /<FairHousingOrDraft\b/, `${page} draws the fair housing box (or the draft note)`)
    assert.match(src, /<WordsStandIn\b/, `${page} scans the description as it is typed`)
    assert.match(src, /!p\.verified && <DraftNote/, `${page} shows the draft note to an account that is not verified`)
    for (const card of ['UnitCard', 'PetsCard', 'AmenitiesCard', 'PhotosCard', 'FloorPlansCard', 'MediaCard', 'SaleFinancialsFields', 'TypeCard', 'LocationStandIn']) {
      assert.match(src, new RegExp(`<${card}\\b`), `${page} has the ${card} fields`)
    }
  }
  const parts = read(PARTS_DIR + 'PreviewParts.jsx')
  assert.match(parts, /<FairHousingCard\b/, 'the fair housing card is the real one')
  assert.match(parts, /disabled=\{!p\.fhAck\}/, 'Post Cuna waits for the fair housing box')
  assert.match(parts, /if \(!p\.verified\) return/, 'an account that is not verified never reaches the checks for posting')
})

test('the sample home is made up and passes every rule except the photos', () => {
  assert.match(SAMPLE_FORM.address, /^123 Sample Street/)
  assert.equal(Object.keys(SAMPLE_FORM).sort().join(), Object.keys(EMPTY_FORM).sort().join())
  assert.deepEqual(Object.keys(fieldErrors({ form: SAMPLE_FORM, photoCount: 0 })), ['photos'])
  assert.deepEqual(Object.keys(fieldErrors({ form: SAMPLE_FORM, photoCount: 3 })), [])
  const facts = formFacts({ form: SAMPLE_FORM, photoCount: 3, fhAck: true })
  assert.equal(facts.fhScan.blocked.length, 0)
  assert.equal(facts.risk.level, 'ok')
  assert.deepEqual(facts.ready, { details: true, costs: true, amenities: true, photos: true, review: true })
  assert.equal(firstProblem({ form: SAMPLE_FORM, photoCount: 3, fhAck: true }), null)
})

test('the final check stops for the same things, in the same order, as the real page', () => {
  const ok = { form: SAMPLE_FORM, photoCount: 3, fhAck: true }
  assert.match(firstProblem({ ...ok, fhAck: false }).message, /fair housing box/)
  assert.match(firstProblem({ ...ok, photoCount: 2 }).message, /at least 3 photos/)
  assert.equal(firstProblem({ ...ok, photoCount: 2 }).tab, 3)
  // FARE Act: a blank fee is not an answer.
  const noFee = firstProblem({ ...ok, form: { ...SAMPLE_FORM, application_fee: '' } })
  assert.match(noFee.message, /^FARE Act: fill in every fee/)
  assert.equal(noFee.tab, 1)
  assert.match(firstProblem({ ...ok, form: { ...SAMPLE_FORM, security_deposit: '9000' } }).message, /caps the security deposit/)
  assert.match(firstProblem({ ...ok, form: { ...SAMPLE_FORM, other_fees: [{ description: 'Amenity fee', amount: '' }] } }).message, /has no amount/)
  // Fair housing wording comes first, before anything else is looked at.
  const fh = firstProblem({ ...ok, fhAck: false, form: { ...SAMPLE_FORM, description: 'No vouchers. No children.' } })
  assert.match(fh.message, /fair housing law/)
  assert.equal(fh.tab, 0)
  assert.match(firstProblem({ ...ok, form: { ...SAMPLE_FORM, pets_policy: '' } }).message, /pets policy/)
  assert.match(firstProblem({ ...ok, form: { ...SAMPLE_FORM, city: 'Hoboken' } }).message, /five boroughs/)
  assert.match(firstProblem({ ...ok, form: { ...SAMPLE_FORM, address: '' } }).message, /street address/)
  assert.match(firstProblem({ ...ok, form: { ...SAMPLE_FORM, listing_type: 'sale', price: '850000' } }).message, /property type/)
  assert.match(firstProblem({ ...ok, videoOk: false }).message, /YouTube or Vimeo/)
  assert.match(firstProblem({ ...ok, form: { ...SAMPLE_FORM, months_free: '12' } }).message, /Free months/)
  assert.match(firstProblem({ ...ok, form: EMPTY_FORM, photoCount: 0 }).message, /pets policy/)
})

test('option A: ten steps hold every required field, and a problem opens the right step', () => {
  for (const sale of [false, true]) {
    const steps = stepList(sale)
    assert.equal(steps.length, 10)
    assert.equal(steps.at(-1).id, 'review')
    assert.equal(new Set(steps.map(s => s.id)).size, 10)
  }
  const steps = stepList(false)
  const held = steps.flatMap(s => s.fields)
  for (const key of Object.keys(fieldErrors({ form: EMPTY_FORM, photoCount: 0 }))) assert.ok(held.includes(key), `a step shows what is wrong with ${key}`)
  const form = { ...SAMPLE_FORM, application_fee: '' }
  const facts = formFacts({ form, photoCount: 3 })
  const by = Object.fromEntries(steps.map(s => [s.id, stepProblems(s, { form, facts })]))
  assert.deepEqual(Object.keys(by).filter(k => by[k].length > 0), ['costs'])
  assert.equal(stepForProblem(steps, { tab: 1 }, by), 'costs')
  assert.equal(stepForProblem(steps, { tab: 3 }, { ...by, photos: ['x'] }), 'photos')
  // Wording the law does not allow is said on the description step.
  const bad = { ...SAMPLE_FORM, description: 'No vouchers.' }
  const words = stepProblems(steps.find(s => s.id === 'words'), { form: bad, facts: formFacts({ form: bad, photoCount: 3 }) })
  assert.equal(words.length, 1)
  // A sale has no rental fees to ask for.
  assert.deepEqual(stepList(true).find(s => s.id === 'costs').fields, [])
})

test('option B: four parts, each with a one-line summary and what it still needs', () => {
  const parts = partList(false)
  assert.deepEqual(parts.map(x => x.id), ['details', 'costs', 'amenities', 'photos'])
  const ctx = { form: SAMPLE_FORM, facts: formFacts({ form: SAMPLE_FORM, photoCount: 0 }) }
  assert.deepEqual(parts.map(x => partProblems(x.id, ctx).length), [0, 0, 0, 1])
  const empty = { form: EMPTY_FORM, facts: formFacts({ form: EMPTY_FORM, photoCount: 0 }) }
  assert.deepEqual(parts.map(x => partProblems(x.id, empty).length), [5, 3, 1, 1])
  assert.equal(partSummary('details', { form: SAMPLE_FORM }), 'For rent · 123 Sample Street, Apt 4B · $3,500/mo · 2 bed, 1 bath')
  assert.equal(partSummary('costs', { form: SAMPLE_FORM }), '$7,020 due at signing · 12 month lease')
  assert.equal(partSummary('amenities', { form: SAMPLE_FORM }), 'Pets allowed · 3 amenities')
  assert.equal(partSummary('photos', { form: SAMPLE_FORM, photoCount: 1, planCount: 1 }), '1 of at least 3 photos · 1 floor plan')
  assert.equal(partSummary('details', { form: EMPTY_FORM }), 'For rent · no address yet · no price yet')
  assert.equal(partSummary('costs', { form: EMPTY_FORM }), 'No fees entered yet')
  // A sale never says /mo, and has no rental fees to fill in.
  const sale = { ...SAMPLE_FORM, listing_type: 'sale', property_type: 'condo', price: '850000' }
  assert.match(partSummary('details', { form: sale }), /For sale, Condo · .* · \$850,000 ·/)
  assert.doesNotMatch(partSummary('details', { form: sale }), /\/mo/)
  assert.deepEqual(partProblems('costs', { form: sale, facts: formFacts({ form: sale }) }), [])
})

test('the card shown is built for ListingCard: no link, no photos from the device, price through priceText', () => {
  const row = previewListing(SAMPLE_FORM)
  assert.equal(row.id, null)
  assert.deepEqual(row.photos, [])
  assert.equal(priceText(row), '$3,500/mo')
  const none = previewListing(EMPTY_FORM)
  assert.equal(none.price, null)
  assert.equal(none.bedrooms, null)
  const parts = read(PARTS_DIR + 'PreviewParts.jsx')
  assert.match(parts, /<ListingCard listing=\{previewListing\(form\)\}/)
  for (const file of CODE) assert.doesNotMatch(bare(file), /ls-card|className="ls-/, `${file} draws no card of its own`)
})

// ---------------------------------------------------------------------------
// Look and words
// ---------------------------------------------------------------------------
test('post.css uses tokens only: no hex, no rgb(), and every class is pvp-', () => {
  const css = read(CSS)
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '')
  assert.doesNotMatch(rules, /#[0-9a-fA-F]{3,8}\b/, 'no hex colour')
  assert.doesNotMatch(rules, /\b(rgb|rgba|hsl|hsla)\s*\(/, 'no rgb() or hsl()')
  const own = [...rules.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m => m[1])
    .filter(c => !/^(pl-|is-|btn-|badge$)/.test(c))
  for (const c of own) assert.match(c, /^pvp-/, `.${c} carries the pvp- prefix`)
  for (const file of CODE.filter(f => f.endsWith('.jsx'))) {
    assert.doesNotMatch(read(file), /style=\{\{/, `${file} has no inline style`)
    assert.doesNotMatch(read(file), /#[0-9a-fA-F]{6}\b/, `${file} has no hex colour`)
  }
})

test('the words: no em dashes, a home is a Cuna, nothing about what Cuna costs, never a broker or an agent', () => {
  for (const file of [...CODE, CSS]) {
    const src = read(file)
    assert.doesNotMatch(src, /\u2014|\u2013/, `${file} has no em or en dash`)
    assert.doesNotMatch(bare(file), /Cuna is (a|your) (broker|agent)|Cuna, your (broker|agent)/i, `${file} never calls Cuna a broker or an agent`)
    assert.doesNotMatch(bare(file), /\b(free to (post|use)|no charge|pricing|subscription)\b/i, `${file} says nothing about what Cuna costs`)
    assert.doesNotMatch(bare(file), />[^<{]*\blistings?\b[^<{]*</i, `${file} calls a home a Cuna in what a person reads`)
  }
})

test('each option links to the other at the address the integrator mounts', () => {
  assert.deepEqual(PREVIEW_POST_PATHS, { a: '/preview/post-a', b: '/preview/post-b' })
  for (const path of Object.values(PREVIEW_POST_PATHS)) assert.match(path, /^\/preview\//)
})
