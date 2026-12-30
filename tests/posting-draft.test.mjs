// A half-filled Post listing form survives a closed tab
// (src/lib/listingDraft.js), and the promises the two forms make about
// photos, status and leaving. No browser, no network.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  DRAFT_MAX_AGE_DAYS, DRAFT_PREFIX, cleanDraft, clearAllDrafts, clearDraft, draftKey, isDirty, loadDraft, saveDraft,
} from '../src/lib/listingDraft.js'
import {
  BOROUGHS, boroughOptions, cleanOtherFees, fieldErrors, formProblem, isBorough, otherFeeProblem, reviewRows, sectionState,
} from '../src/components/post/formHelpers.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

function fakeStorage(broken = false) {
  const map = new Map()
  return {
    map,
    get length() { return map.size },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => { if (broken) throw new Error('blocked'); return map.has(k) ? map.get(k) : null },
    setItem: (k, v) => { if (broken) throw new Error('blocked'); map.set(k, String(v)) },
    removeItem: (k) => { if (broken) throw new Error('blocked'); map.delete(k) },
  }
}

const EMPTY = { address: '', city: '', state: 'NY', price: '', description: '', lease_term_months: '12', other_fees: [], doorman: false, elevator: false }
const typed = { ...EMPTY, address: '31-10 23rd Ave', city: 'Queens', price: '3200', doorman: true, other_fees: [{ description: 'Amenity fee', amount: '50' }] }

test('what was typed comes back for the same person', () => {
  const s = fakeStorage()
  assert.equal(saveDraft(s, 'user-1', typed, EMPTY), true)
  assert.deepEqual(loadDraft(s, 'user-1', EMPTY), typed)
  assert.equal(draftKey('user-1'), DRAFT_PREFIX + 'user-1')
})

test('a draft belongs to one person: nobody else on this browser gets it', () => {
  const s = fakeStorage()
  saveDraft(s, 'user-1', typed, EMPTY)
  assert.equal(loadDraft(s, 'user-2', EMPTY), null)
  assert.equal(loadDraft(s, '', EMPTY), null)
  assert.equal(loadDraft(s, undefined, EMPTY), null)
  assert.equal(saveDraft(s, undefined, typed, EMPTY), false, 'nothing is kept for nobody')
  assert.equal(s.map.size, 1)
})

test('only the form\'s own fields are kept: never photos, never anything else', () => {
  const s = fakeStorage()
  const withExtras = { ...typed, photos: ['blob:1'], floorPlans: [{}], fhAck: true, password: 'x', token: 'y', user: { id: 1 } }
  saveDraft(s, 'user-1', withExtras, EMPTY)
  const raw = s.map.get(draftKey('user-1'))
  for (const word of ['photos', 'floorPlans', 'fhAck', 'password', 'token', 'blob:']) assert.ok(!raw.includes(word), word + ' must not be stored')
  assert.deepEqual(Object.keys(JSON.parse(raw).form).sort(), Object.keys(EMPTY).sort())
  // And the form passed in is the page's real one: no photo or secret field in it.
  const post = read('src/pages/PostListing.jsx')
  const emptyForm = post.slice(post.indexOf('const EMPTY_FORM = {'), post.indexOf('export default function PostListing'))
  assert.ok(!/photo|plan|password|token|ack/i.test(emptyForm.replace(/\/\/.*$/gm, '')), 'EMPTY_FORM holds no photos and nothing secret')
})

test('stored values are cleaned on the way back in', () => {
  const s = fakeStorage()
  s.setItem(draftKey('u'), JSON.stringify({ savedAt: Date.now(), form: {
    address: 42, city: { evil: true }, price: 'x'.repeat(10000), doorman: 'yes', elevator: true,
    other_fees: [{ description: 7, amount: null }, 'junk', ...Array.from({ length: 40 }, () => ({ description: 'a', amount: '1' }))],
    unknown: 'dropped',
  } }))
  const d = loadDraft(s, 'u', EMPTY)
  assert.equal(d.address, '42')
  assert.equal(d.city, '')
  assert.equal(d.price.length, 6000)
  assert.equal(d.doorman, false, 'only a real true is a tick')
  assert.equal(d.elevator, true)
  assert.equal(d.state, 'NY')
  assert.equal(d.unknown, undefined)
  assert.equal(d.other_fees.length, 20)
  assert.deepEqual(d.other_fees[0], { description: '7', amount: '' })
  assert.deepEqual(d.other_fees[1], { description: '', amount: '' })
  assert.deepEqual(cleanDraft(null, EMPTY), EMPTY)
})

test('an empty form keeps nothing, and emptying the form removes the draft', () => {
  const s = fakeStorage()
  assert.equal(isDirty(EMPTY, EMPTY), false)
  assert.equal(isDirty(typed, EMPTY), true)
  assert.equal(isDirty({ ...EMPTY, doorman: true }, EMPTY), true)
  assert.equal(saveDraft(s, 'u', EMPTY, EMPTY), false)
  assert.equal(s.map.size, 0)
  saveDraft(s, 'u', typed, EMPTY)
  saveDraft(s, 'u', EMPTY, EMPTY)
  assert.equal(s.map.size, 0)
  assert.equal(loadDraft(s, 'u', EMPTY), null)
})

test('an old or unreadable draft is not restored', () => {
  const s = fakeStorage()
  const day = 86400000
  saveDraft(s, 'u', typed, EMPTY, 0)
  assert.deepEqual(loadDraft(s, 'u', EMPTY, DRAFT_MAX_AGE_DAYS * day), typed, 'the last day still counts')
  assert.equal(loadDraft(s, 'u', EMPTY, DRAFT_MAX_AGE_DAYS * day + 1), null)
  assert.equal(s.map.size, 0, 'and the old one is removed')
  s.setItem(draftKey('u'), '{not json')
  assert.equal(loadDraft(s, 'u', EMPTY), null)
  s.setItem(draftKey('u'), JSON.stringify({ form: typed }))
  assert.equal(loadDraft(s, 'u', EMPTY), null, 'no date on it')
  s.setItem(draftKey('u'), 'null')
  assert.equal(loadDraft(s, 'u', EMPTY), null)
})

test('cleared on publish (one person) and on sign-out (everyone), leaving other keys alone', () => {
  const s = fakeStorage()
  saveDraft(s, 'user-1', typed, EMPTY)
  saveDraft(s, 'user-2', typed, EMPTY)
  s.setItem('cuna.onboarding', 'keep')
  clearDraft(s, 'user-1')
  assert.equal(loadDraft(s, 'user-1', EMPTY), null)
  assert.deepEqual(loadDraft(s, 'user-2', EMPTY), typed)
  clearAllDrafts(s)
  assert.deepEqual([...s.map.keys()], ['cuna.onboarding'])
})

test('blocked storage never breaks the form', () => {
  const s = fakeStorage(true)
  assert.equal(saveDraft(s, 'u', typed, EMPTY), false)
  assert.equal(loadDraft(s, 'u', EMPTY), null)
  assert.doesNotThrow(() => clearDraft(s, 'u'))
  assert.doesNotThrow(() => clearAllDrafts(s))
  assert.equal(saveDraft(null, 'u', typed, EMPTY), false)
  assert.equal(loadDraft(null, 'u', EMPTY), null)
})

test('Post listing restores, saves, clears and offers Start over', () => {
  const post = read('src/pages/PostListing.jsx')
  assert.match(post, /loadDraft\(browserStorage\(\), user\?\.id, EMPTY_FORM\)/)
  assert.match(post, /saveDraft\(browserStorage\(\), user\?\.id, form, EMPTY_FORM\)/)
  assert.match(post, /title="Draft restored"/)
  assert.match(post, />Start over</)
  // Cleared as soon as the row exists, before the photos are tried.
  const insertAt = post.indexOf('createdId = listing.id')
  const clearAt = post.indexOf('clearDraft(browserStorage(), user.id)')
  const uploadAt = post.indexOf('await uploadPhotos(listing.id)')
  assert.ok(insertAt > 0 && clearAt > insertAt && uploadAt > clearAt)
  assert.match(read('src/context/AuthContext.jsx'), /clearAllDrafts\(browserStorage\(\)\)/, 'sign-out clears drafts')
})

test('leaving with unsaved work asks first, on both forms', () => {
  const guard = read('src/components/post/useLeaveGuard.js')
  assert.match(guard, /addEventListener\('beforeunload'/)
  assert.match(guard, /closest\('a\[href\]'\)/)
  const shell = read('src/components/post/FormShell.jsx')
  assert.match(shell, /useLeaveGuard\(dirty/)
  assert.match(shell, /title="Leave this page\?"/)
  assert.match(shell, /onBack=\{guard\.onBack\}/)
  for (const f of ['src/pages/PostListing.jsx', 'src/pages/EditListing.jsx']) {
    assert.match(read(f), /\n\s+dirty=\{/, f + ' tells the shell when there is unsaved work')
    assert.match(read(f), /leaveMessage=["{]/)
  }
})

test('a listing is never live with no photos', () => {
  const post = read('src/pages/PostListing.jsx')
  const insert = post.slice(post.indexOf('.insert({'), post.indexOf('.single()'))
  assert.match(insert, /status: 'off_market'/, 'the row starts off market')
  assert.ok(!insert.includes("status: 'active'"), 'and is not inserted as active')
  assert.match(post, /photoUrls\.length > 0 \? \{ status: 'active' \} : \{\}/, 'it goes active only in the write that attaches photos')
  assert.match(post, /Saved, but off market: the photos did not upload/)
  const edit = read('src/pages/EditListing.jsx')
  assert.match(edit, /data\.status === 'off_market' && \(data\.photos \|\| \[\]\)\.length === 0/)
  assert.match(edit, /const goLive = held && status === 'off_market' && allPhotos\.length > 0/)
  assert.match(edit, /needsPhotosFirst\(\{ photos: new Array\(loaded\.current\.photoCount\) \}, newStatus\)/, 'the status menu cannot make an empty listing live')
})

test('"Cuna updated" is said only when a row really came back', () => {
  const edit = read('src/pages/EditListing.jsx')
  assert.match(edit, /\.eq\('id', id\)\.select\('id(, status)?'\)/)
  const check = edit.indexOf('savedRows.length === 0')
  const said = edit.indexOf("'Cuna updated.'")
  assert.ok(check > 0 && said > check, 'the check comes before the message')
})

test('open houses cannot be added in the past', () => {
  const edit = read('src/pages/EditListing.jsx')
  assert.match(edit, /new Date\(ohForm\.id \? endsAt : startsAt\)\.getTime\(\) <= Date\.now\(\)/)
  assert.match(edit, /That time has passed\. Pick a later one\./)
  assert.match(edit, /type="date" min=\{isoToNyFields\(new Date\(\)\.toISOString\(\)\)\.date\}/)
})

const rental = {
  listing_type: 'rent', address: '31-10 23rd Ave', city: 'Queens', state: 'NY', zip_code: '11105', price: '3200', bedrooms: '2', bathrooms: '1',
  security_deposit: '3200', application_fee: '20', move_in_fee: '0', other_fees: [], months_free: '', lease_term_months: '12', pets_policy: 'allowed',
}

test('an "other fee" with no amount is said, not dropped', () => {
  assert.equal(otherFeeProblem([]), null)
  assert.equal(otherFeeProblem(undefined), null)
  assert.equal(otherFeeProblem([{ description: '', amount: '' }]), null, 'an untouched row is ignored')
  assert.equal(otherFeeProblem([{ description: 'Amenity fee', amount: '50' }]), null)
  assert.equal(otherFeeProblem([{ description: 'Amenity fee', amount: 0 }]), null, '0 is an amount')
  assert.match(otherFeeProblem([{ description: 'Amenity fee', amount: '50' }, { description: 'Key fee', amount: '' }]), /^Other fee 2 \(Key fee\) has no amount\. Enter the amount, or remove the fee\.$/)
  assert.match(otherFeeProblem([{ description: '  ', amount: '75' }]), /^Other fee 1 has an amount but no name\./)
  assert.match(otherFeeProblem([{ description: 'Key fee', amount: '-5' }]), /needs an amount of 0 or more/)
  assert.match(otherFeeProblem([{ description: 'Key fee', amount: 'one month' }]), /needs an amount of 0 or more/)
  const form = { ...rental, other_fees: [{ description: 'Key fee', amount: '' }] }
  assert.match(fieldErrors({ form, photoCount: 3 }).other_fees, /Key fee/)
  assert.equal(sectionState({ form, photoCount: 3 }).costs, false)
  assert.deepEqual(formProblem(form), { tab: 1, message: 'Other fee 1 (Key fee) has no amount. Enter the amount, or remove the fee.' })
  assert.equal(formProblem({ ...form, listing_type: 'sale' }), null, 'a sale has no rental fees')
  assert.match(reviewRows({ form, photoCount: 3 }).find(r => r[0] === 'Other fees')[1], /Key fee: no amount/)
})

test('other fees are saved whole: a $0 fee is kept, an empty row is not', () => {
  assert.deepEqual(cleanOtherFees([{ description: ' Amenity fee ', amount: '50' }, { description: '', amount: '' }, { description: 'Bike room', amount: 0 }]),
    [{ description: 'Amenity fee', amount: 50 }, { description: 'Bike room', amount: 0 }])
  assert.deepEqual(cleanOtherFees(null), [])
  // Both pages save through listingColumns(), which cleans the fees.
  assert.match(read('src/components/post/listingColumns.js'), /cleanOtherFees\(form\.other_fees\)/)
  for (const f of ['src/pages/PostListing.jsx', 'src/pages/EditListing.jsx']) {
    const src = read(f)
    assert.match(src, /\.\.\.listingColumns\(form, \{ neighborhoodName, geo(, edit: true)? \}\)/)
    assert.match(src, /formProblem\(form\)/)
    assert.ok(!src.includes('.filter(f => f.description && f.amount)'), f + ' no longer drops half-filled fees silently')
  }
})

test('the borough is a fixed choice and the state is always NY', () => {
  assert.deepEqual(BOROUGHS, ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island'])
  for (const b of BOROUGHS) assert.equal(isBorough(b), true)
  assert.equal(isBorough('brooklyn '), true)
  assert.equal(isBorough('New York'), true, 'older listings stay valid')
  assert.equal(isBorough('Astoria'), false)
  assert.equal(isBorough('Hoboken'), false)
  assert.equal(isBorough(''), false)
  assert.deepEqual(boroughOptions(''), BOROUGHS)
  assert.deepEqual(boroughOptions('Queens'), BOROUGHS)
  assert.deepEqual(boroughOptions('Astoria'), [...BOROUGHS, 'Astoria'], 'what is already there is shown, not silently dropped')
  assert.equal(fieldErrors({ form: { ...rental, city: '' }, photoCount: 3 }).city, 'Choose the borough.')
  assert.equal(fieldErrors({ form: { ...rental, city: 'Astoria' }, photoCount: 3 }).city, 'Choose one of the five boroughs.')
  assert.deepEqual(formProblem({ ...rental, city: 'Astoria' }), { tab: 0, message: 'Choose one of the five boroughs.' })
  assert.equal(formProblem(rental), null)
  // Every name the form offers is one bulk upload accepts.
  const csv = read('src/lib/csvListings.js')
  for (const b of BOROUGHS) assert.ok(csv.includes(`'${b.toLowerCase()}'`), b + ' is accepted by bulk upload too')
  const sections = read('src/components/post/ListingSections.jsx')
  assert.match(sections, /label="Borough" required as="select"/)
  assert.ok(!/label="State"/.test(sections), 'no state box to type in')
  assert.ok(!/label="City"/.test(sections))
})

test('a listing with no address, borough, bedrooms or bathrooms is stopped, as "Still to do" says', () => {
  const full = { listing_type: 'rental', address: '1 Main St', city: 'Brooklyn', bedrooms: '0', bathrooms: '1', other_fees: [] }
  assert.equal(formProblem(full), null, 'a studio (0 bedrooms) is complete')
  assert.deepEqual(formProblem({ ...full, address: ' ' }), { tab: 0, message: 'Enter the street address.' })
  assert.deepEqual(formProblem({ ...full, city: '' }), { tab: 0, message: 'Choose the borough.' })
  assert.deepEqual(formProblem({ ...full, bedrooms: '' }), { tab: 0, message: 'Enter the number of bedrooms. A studio is 0.' })
  assert.deepEqual(formProblem({ ...full, bathrooms: null }), { tab: 0, message: 'Enter the number of bathrooms.' })
  // The same words the field itself shows.
  const e = fieldErrors({ form: { ...full, address: '', city: '', bedrooms: '', bathrooms: '' }, photoCount: 3 })
  assert.equal(e.address, 'Enter the street address.'); assert.equal(e.city, 'Choose the borough.')
})
