// The fair-housing scan of a listing description (src/lib/fairHousing.js):
// a stated tenant preference is caught, a fact about the home or the area is
// not. Tightening only: everything the scan caught before is still caught.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scanDescription, scanAssistantOutput } from '../src/lib/fairHousing.js'
import { validateListing } from '../src/lib/listingQuality.js'

const blocked = (t) => scanDescription(t).blocked.map(h => h.phrase)
const flagged = (t) => scanDescription(t).flagged.map(h => h.phrase)

test('a stated preference for a kind of tenant is blocked', () => {
  const cases = [
    ['Quiet adults preferred.', 'quiet adults preferred'],
    ['Professionals preferred', 'professionals preferred'],
    ['Students are preferred.', 'students are preferred'],
    ['Mature couple strongly preferred', 'mature couple strongly preferred'],
    ['Single occupant preferred', 'single occupant preferred'],
    ['Owner prefers a mature couple.', 'prefers a mature couple'],
    ['We are looking for a quiet professional.', 'looking for a quiet professional'],
    ['Seeking working professionals', 'seeking working professionals'],
    ['Preference given to seniors', 'preference given to seniors'],
    ['Young professionals preferred', 'young professionals preferred'],
  ]
  for (const [text, phrase] of cases) {
    assert.ok(blocked(text).includes(phrase), text + ' -> ' + JSON.stringify(blocked(text)))
    assert.equal(scanDescription(text).blocked.find(h => h.phrase === phrase).label, 'Tenant preference')
  }
})

test('"ideal for <a kind of person>" is flagged for a second look', () => {
  const cases = [
    ['Ideal for students.', 'ideal for students'],
    ['Perfect for a young professional couple', 'perfect for a young professional couple'],
    ['Great for retirees', 'great for retirees'],
    ['Best suited for a single person', 'suited for a single person'],
    ['Good for couples', 'good for couples'],
  ]
  for (const [text, phrase] of cases) {
    assert.deepEqual(flagged(text), [phrase], text)
    assert.deepEqual(blocked(text), [], text)
  }
  // The fixed phrases from before still answer once, not twice.
  assert.deepEqual(flagged('Perfect for students'), ['perfect for students'])
  assert.deepEqual(flagged('Ideal for young professionals'), ['young professionals'])
})

test('facts about the home or the area are left alone', () => {
  const facts = [
    'Student housing nearby.',
    'Two blocks from the student union and a senior center.',
    'A couple of blocks from the L train.',
    'Looking for a couple of minutes from the park? This is it.',
    'Perfect for entertaining, with a great home office.',
    'Ideal for working from home.',
    'Preferred lender available. Pets preferred floor is the second.',
    'Students welcome. Vouchers welcome.',
    'Adult swim hours at the building pool.',
    'A student-friendly budget.',
    'Suitable for a wheelchair: step-free entrance and an elevator.',
    'Quiet block, professional management, single-level layout.',
    'Great for cooking: a professional range and a large island.',
    'Senior housing is across the street.',
    'Sunny one-bedroom with a renovated kitchen, hardwood floors and a south-facing living room.',
  ]
  for (const text of facts) {
    const s = scanDescription(text)
    assert.deepEqual([s.blocked, s.flagged], [[], []], text)
  }
})

test('nothing was loosened: the old phrases still answer as before', () => {
  assert.deepEqual(blocked('No vouchers, adults only.'), ['no vouchers', 'adults only'])
  assert.deepEqual(blocked('Working professionals only'), ['working professionals only'])
  assert.deepEqual(flagged('No students please'), ['no students'])
  assert.deepEqual(flagged('perfect for retirees'), ['perfect for retirees'])
})

test('the forms refuse a blocked preference and let a flag through', () => {
  const form = { listing_type: 'rent', price: '3000', security_deposit: '0', application_fee: '0', move_in_fee: '0' }
  const msgs = (description) => validateListing({ form: { ...form, description }, photoCount: 3 }).map(e => e.message)
  assert.ok(msgs('Quiet adults preferred.').some(m => /fair housing/.test(m)))
  assert.deepEqual(msgs('Ideal for students.'), [])
  assert.deepEqual(msgs('Student housing nearby.'), [])
})

test('the assistant scan inherits the new rules and still passes plain home facts', () => {
  assert.equal(scanAssistantOutput('This one is ideal for students.').ok, false)
  assert.equal(scanAssistantOutput('The owner prefers a mature couple.').ok, false)
  assert.equal(scanAssistantOutput('I found 3 homes in Astoria under $3,000. Two are a couple of blocks from the N train.').ok, true)
  assert.equal(scanAssistantOutput('Are you looking for a one-bedroom or a studio?').ok, true)
})
