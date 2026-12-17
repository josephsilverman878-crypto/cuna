// Post listing and Edit listing: the pure helpers behind the form
// (src/components/post/formHelpers.js) and a few promises the two pages make.
// No network, no database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import {
  AMENITIES, SECTION_IDS, amenityFlags, amenityNames, fieldErrors, missingColumnMessage, reviewRows,
  sectionForTab, sectionList, sectionState, totalDueAtSigning,
} from '../src/components/post/formHelpers.js'
import { validateListing } from '../src/lib/listingQuality.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const POST_DIR = 'src/components/post/'
const FILES = [
  'src/pages/PostListing.jsx', 'src/pages/EditListing.jsx',
  'src/components/LocationCheck.jsx', 'src/components/SaleFinancialsFields.jsx', 'src/components/FillFromNotes.jsx',
  'src/components/ListingCheckup.jsx', 'src/components/DraftDescription.jsx', 'src/components/FairHousingNotice.jsx',
  'src/components/VerificationChecks.jsx',
  ...readdirSync(new URL('../' + POST_DIR, import.meta.url)).map(f => POST_DIR + f),
]

const good = {
  listing_type: 'rent', property_type: '', address: '31-10 23rd Ave', city: 'Queens', state: 'NY', zip_code: '11105',
  price: '3200', bedrooms: '2', bathrooms: '1', sqft: '', available_date: '', description: 'Bright two bedroom near the park.',
  security_deposit: '3200', application_fee: '20', move_in_fee: '0', other_fees: [{ description: 'Amenity fee', amount: '50' }],
  months_free: '1', lease_term_months: '12', video_url: '', tour_3d_url: '', pets_policy: 'allowed',
  doorman: false, elevator: true, gym: false, laundry: true, dishwasher: false, hardwood: false, roof_deck: false,
  central_air: false, washer_dryer: true, parking: false, storage: false,
}

test('the amenities saved are the same names, in the same order, as before', () => {
  assert.deepEqual(AMENITIES.map(a => a[1]), ['Doorman', 'Elevator', 'Gym', 'Laundry', 'Dishwasher', 'Hardwood floors', 'Roof deck', 'Central air', 'Washer/dryer', 'Parking', 'Storage'])
  assert.deepEqual(amenityNames(good), ['Elevator', 'Laundry', 'Washer/dryer'])
  const flags = amenityFlags(['Laundry', 'Washer/dryer', 'Something old'])
  assert.equal(flags.laundry, true)
  assert.equal(flags.washer_dryer, true)
  assert.equal(flags.doorman, false)
  assert.deepEqual(amenityNames({ ...flags }), ['Laundry', 'Washer/dryer'])
})

test('the total due at signing is rent plus every fee', () => {
  assert.equal(totalDueAtSigning(good), 3200 + 3200 + 20 + 0 + 50)
  assert.equal(totalDueAtSigning({ price: '', other_fees: [] }), 0)
})

test('old tab numbers still lead to a part of the form', () => {
  assert.deepEqual(SECTION_IDS, ['details', 'costs', 'amenities', 'photos', 'review'])
  assert.equal(sectionForTab(3), 'photos')
  assert.equal(sectionForTab(99), 'details')
  assert.deepEqual(sectionList(false).map(s => s.id), SECTION_IDS)
  assert.equal(sectionList(true)[1].label, 'Sale details')
})

test('a clean listing has nothing to fix, and agrees with validateListing', () => {
  assert.deepEqual(fieldErrors({ form: good, photoCount: 3 }), {})
  assert.deepEqual(validateListing({ form: good, photoCount: 3 }), [])
  assert.deepEqual(sectionState({ form: good, photoCount: 3, fhAck: true }), { details: true, costs: true, amenities: true, photos: true, review: true })
})

test('every problem validateListing reports has a line next to a field', () => {
  const cases = [
    [{ ...good, price: '10' }, 3, 'price'],
    [{ ...good, application_fee: '' }, 3, 'application_fee'],
    [{ ...good, move_in_fee: '-5' }, 3, 'move_in_fee'],
    [{ ...good, security_deposit: '9000' }, 3, 'security_deposit'],
    [good, 2, 'photos'],
  ]
  for (const [form, photoCount, field] of cases) {
    assert.ok(validateListing({ form, photoCount }).length > 0, field + ': validateListing should refuse')
    assert.ok(fieldErrors({ form, photoCount })[field], field + ': the field should say what to fix')
  }
})

test('the page-level gates have a line next to a field too', () => {
  assert.ok(fieldErrors({ form: { ...good, pets_policy: '' }, photoCount: 3 }).pets_policy)
  assert.ok(fieldErrors({ form: { ...good, months_free: '12' }, photoCount: 3 }).months_free)
  assert.ok(fieldErrors({ form: { ...good, lease_term_months: '40' }, photoCount: 3 }).lease_term_months)
  const sale = { ...good, listing_type: 'sale', price: '850000', property_type: '' }
  const e = fieldErrors({ form: sale, photoCount: 3 })
  assert.ok(e.property_type)
  assert.equal(e.security_deposit, undefined, 'a sale has no rental fees to fill in')
  assert.equal(sectionState({ form: { ...sale, property_type: 'condo' }, photoCount: 3 }).costs, true)
})

test('a sale with no property type marks the part that holds the choice', () => {
  const sale = { ...good, listing_type: 'sale', price: '850000', property_type: '' }
  // Post listing asks for the type in Details; Edit listing asks in the costs part.
  const post = sectionState({ form: sale, photoCount: 3 })
  assert.equal(post.details, false)
  assert.equal(post.costs, true)
  const edit = sectionState({ form: sale, photoCount: 3, typeIn: 'costs' })
  assert.equal(edit.details, true)
  assert.equal(edit.costs, false)
})

test('the section list is a hint: unfinished parts are marked', () => {
  const s = sectionState({ form: { ...good, pets_policy: '', address: '' }, photoCount: 1, videoOk: false, fhAck: false, fhBlocked: 0 })
  assert.deepEqual(s, { details: false, costs: true, amenities: false, photos: false, review: false })
  assert.equal(sectionState({ form: good, photoCount: 3, fhBlocked: 1 }).details, false)
})

test('the review table shows every fee and says the renter pays no broker fee', () => {
  const rows = reviewRows({ form: good, neighborhoodName: 'Astoria', geo: { label: '31-10 23rd Ave, Queens' }, photoCount: 3, planCount: 1, netPreview: 2933 })
  const get = (label) => rows.find(r => r[0] === label)
  assert.equal(get('Rent')[1], '$3,200/mo')
  assert.equal(get('Security deposit')[1], '$3,200')
  assert.equal(get('Application fee')[1], '$20')
  assert.equal(get('Move-in fee')[1], '$0')
  assert.equal(get('Other fees')[1], 'Amenity fee: $50')
  assert.equal(get('Total at signing')[1], '$6,470')
  assert.match(get('Broker fee')[1], /None paid by the renter/)
  assert.match(get('Lease')[1], /12 months, 1 free, net effective \$2,933\/mo/)
  assert.equal(get('Photos')[1], '3 photos · 1 floor plan')
  assert.equal(get('Address')[1], '31-10 23rd Ave · Astoria')
  const sale = reviewRows({ form: { ...good, listing_type: 'sale', property_type: 'coop', price: '850000', maintenance: '1200' }, photoCount: 3 })
  assert.equal(sale.find(r => r[0] === 'Asking price')[1], '$850,000')
  assert.equal(sale.find(r => r[0] === 'Maintenance')[1], '$1,200/mo')
  assert.equal(sale.find(r => r[0] === 'Broker fee'), undefined)
  const empty = reviewRows({ form: { ...good, bedrooms: '', pets_policy: '' }, photoCount: 0 })
  assert.equal(empty.find(r => r[0] === 'Bedrooms')[2], true)
  assert.equal(empty.find(r => r[0] === 'Photos')[2], true)
})

test('a missing required column is said in plain words', () => {
  assert.match(missingColumnMessage({ code: '23502', message: 'null value in column "bedrooms" of relation "listings" violates not-null constraint' }), /fill in the bedrooms and try again/)
  assert.equal(missingColumnMessage({ code: '23505', message: 'duplicate' }), null)
  assert.equal(missingColumnMessage(null), null)
})

test('no em dash in anything a person can read, and no inline style blocks', () => {
  for (const f of FILES) {
    const src = read(f)
    // Comments may keep theirs; strings and JSX text may not.
    const code = src.split('\n').filter(line => !line.trim().startsWith('//') && !line.trim().startsWith('{/*')).join('\n')
    assert.ok(!code.includes('—'), f + ' has an em dash outside a comment')
    assert.ok(!src.includes('style={{'), f + ' has an inline style block')
    assert.ok(!src.includes('window.confirm'), f + ' uses window.confirm (use ui/ConfirmDialog)')
    assert.ok(!src.includes('BottomNav'), f + ' still draws the old bottom nav')
  }
})

test('FARE Act: the forms have no field for a broker fee paid by the renter', () => {
  for (const f of FILES) {
    const src = read(f)
    assert.ok(!/broker_fee|brokerFee|tenant_fee/.test(src), f + ' must not add a broker fee field')
  }
  assert.match(read('src/components/post/ListingSections.jsx'), /cannot be charged a broker fee/)
})

test('the invariants of the two pages are still in place', () => {
  const post = read('src/pages/PostListing.jsx')
  const edit = read('src/pages/EditListing.jsx')
  // Two writes (the insert, the photo update) and two reads (is this address
  // already live, and what was saved after a failure).
  assert.equal((post.match(/\.from\('listings'\)/g) || []).length, 4, 'Post: one insert, one photo update, two reads')
  assert.equal((post.match(/\.insert\(/g) || []).length, 1, 'Post: one insert')
  assert.equal((post.match(/from\('listings'\)\.update\(/g) || []).length, 1, 'Post: one update')
  assert.equal((edit.match(/\.from\('listings'\)/g) || []).length, 3, 'Edit: one read, one save, one status change')
  // The row starts off market and turns active with its photos (tests/posting-draft.test.mjs).
  assert.match(post, /status: 'off_market'/)
  assert.match(post, /status: 'active'/)
  assert.match(post, /profile && !profile\.verified/)
  assert.match(post, /markFirst\(user\.id, 'first_listing'\)/)
  for (const src of [post, edit]) {
    assert.match(src, /validateListing\(/)
    assert.match(src, /scanDescription\(form\.description\)/)
    assert.match(src, /if \(!fhAck\)/)
    assert.match(src, /useBottomBarRef|FormShell/)
  }
  assert.match(read('src/components/post/FormShell.jsx'), /useBottomBarRef/)
  assert.match(edit, /ConfirmDialog/)
  for (const f of ['src/components/FillFromNotes.jsx', 'src/components/ListingCheckup.jsx', 'src/components/DraftDescription.jsx']) {
    const src = read(f)
    assert.ok(!src.includes('import.meta.env'), f + ' must read AI flags through src/lib/ai.js')
    assert.match(src, /aiFeature\(/)
  }
})

test('post.css uses tokens: no raw hex colours', () => {
  const css = read('src/styles/pages/post.css').replace(/\/\*[\s\S]*?\*\//g, '')
  assert.equal((css.match(/#[0-9a-fA-F]{3,8}\b/g) || []).length, 0)
  assert.ok(!/rgba?\(/.test(css), 'no raw rgb colours')
})
