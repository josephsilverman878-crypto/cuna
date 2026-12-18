// No catfish listings: the pure checks behind Post listing, Edit listing and
// the CSV upload (src/lib/listingRisk.js). No network, no database.
// The same sentences are probed in cuna-security/68-no-fake-listings-test.sql
// against the database's copy of these rules, so the two can be compared.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  WORDING_RULES, SERVER_RULE_IDS, scanWording, priceFloor, priceReasons, addressKey, dHash, hammingHex,
  usefulHash, hashToBigintText, photoReasons, paceReasons, duplicateReasons, assessListing, blockMessage,
  serverRiskId, serverRiskMessage, RENT_FLOORS, SALE_FLOOR, sqlWordingRows, sqlNeutralSteps, sqlPattern,
  MEDIUM_RULE_IDS, SALE_MEDIUM_RULE_IDS, NEW_POSTER_PER_DAY,
} from '../src/lib/listingRisk.js'
import { existsSync } from 'node:fs'
import { addressProbe, loadRiskFacts, listingReview, storePhotoHashes, riskSqlReady, resetRiskSqlReady } from '../src/lib/listingRiskFacts.js'

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const ids = (text) => scanWording(text).map(r => r.id).sort()

test('the rule ids are the ones 68-no-fake-listings.sql knows', () => {
  assert.deepEqual(SERVER_RULE_IDS, [
    'payment_method', 'wire_or_crypto', 'money_before_viewing', 'owner_away', 'cannot_show', 'off_platform', 'email', 'phone',
    'link', 'personal_data', 'price_floor', 'price_band',
  ])
  assert.deepEqual(MEDIUM_RULE_IDS, ['owner_away', 'link', 'personal_data'])
  assert.deepEqual(SALE_MEDIUM_RULE_IDS, ['wire_or_crypto', 'owner_away', 'link', 'personal_data'])
  assert.deepEqual(RENT_FLOORS, { 0: 1000, 1: 1200, 2: 1500, 3: 1800, 4: 2100 })
  assert.equal(SALE_FLOOR, 100000)
})

test('the same sentences the database test probes', () => {
  assert.deepEqual(ids('Pay the deposit by Zelle and we hold it for you.'), ['payment_method'])
  assert.deepEqual(ids('No showings on Sundays. Laundry in the building.'), [])
  assert.deepEqual(ids('Call 212-555-0123 for details.'), ['phone'])
  assert.deepEqual(ids('$3,450 a month, 1,200 sq ft, built 1925, zip 10021.'), [])
  assert.deepEqual(ids('More at www.example.com today.'), ['link'])
  assert.deepEqual(ids('I am out of the country and will mail you the keys.'), ['cannot_show', 'owner_away'])
  assert.deepEqual(ids('WhatsApp me or write to landlord@example.com'), ['email', 'link', 'off_platform'])
  assert.equal(addressKey('123 East 4th Street Apt 5'), addressKey('123 E. 4th St #5'))
  assert.notEqual(addressKey('123 E 4th St #5'), addressKey('123 E 4th St #6'))
  assert.equal(priceFloor('rent', 2), 1500)
  assert.equal(priceFloor('sale', 3), 100000)
})

test('scam wording is found, and ordinary listing words are not', () => {
  const scams = {
    payment_method: ['Deposit via Western Union only', 'We accept gift cards', 'Pay with Amazon gift cards', 'Cash App works'],
    wire_or_crypto: ['Pay with bitcoin', 'Please wire the deposit today'],
    money_before_viewing: ['Send the first month before you see it', 'A $200 hold fee secures it', 'Deposit to secure the unit today'],
    owner_away: ['The owner is currently overseas', 'I am out of the country'],
    cannot_show: ['We will ship the keys', 'Keys by mail after payment', 'No viewings.', 'Drive by only, do not knock', 'We cannot show it, sorry.', 'I will mail you the key'],
    off_platform: ['Message me on WhatsApp', 'Text only please', 'Contact me directly at the number', 'Find me on Signal'],
    email: ['Write to me at gmail', 'jane dot doe at gmail dot com', 'jane@example.org'],
    phone: ['(718) 555-0101', '+1 646.555.0123', '9175550199'],
  }
  for (const [id, list] of Object.entries(scams)) {
    for (const text of list) assert.ok(ids(text).includes(id), `${id}: ${text} -> ${ids(text)}`)
  }
  const clean = [
    'Bright two bedroom, pre-wired for cable, near the 4 5 6 trains.',
    'Rent includes heat and hot water, available before the 1st, viewings by appointment.',
    'No showings on weekends. Laundry in the building.',
    'Photos cannot show how bright the living room is.',
    'Built in 1925, renovated 2019. 1,100 sq ft. $3,200 a month.',
    'Two blocks from St. Marks Pl and Washington Sq.',
    'Signal box at the corner was restored.',
    'Gas, electric and wifi are separate.',
  ]
  for (const text of clean) assert.deepEqual(ids(text), [], text)
})

// Honest wording the two reviews found refused or flagged. Each is probed
// in 68-no-fake-listings-test.sql too (HONEST below), so both stay in step.
export const HONEST = [
  'No fee. No holding fee, no application fee.',
  'Amenity reservation fee $50 for the roof deck.',
  'One month security deposit to secure the apartment at lease signing.',
  'Two sets of keys plus a mail key.',
  'No showings without an appointment.',
  'No showings Sundays.',
  'No showings this week, open house Saturday.',
  'No in-person showings; live video tours available.',
  'Occupied, cannot be shown until March 1.',
  'Tenant in place: cannot show the unit until March 1.',
  "Photos can't show you how big the terrace is.",
  'Feel free to drive by and look at the block first.',
  'Contact me on Cuna for a viewing.',
  'Send proof of funds before a showing.',
  'Never send money before you see the apartment.',
  'Receive a $500 Amazon gift card when you sign a 12-month lease!',
  'BBL 3012340056, RLS listing ID 2345678901.',
  'Social Security income and vouchers welcome.',
  'No SSN required, ITIN accepted.',
  'Credit check link is sent after your viewing through our application portal.',
  'Washer and dryer in unit.Co-op building with a gym.',
  'Corner building.Me and my team show it daily.',
]

test('honest wording is not refused or flagged', () => {
  for (const text of HONEST) assert.deepEqual(ids(text), [], text)
})

test('a sale may mention a wire or crypto (looked at, not refused); a rental may not', () => {
  assert.deepEqual(scanWording('Contract deposit by wire transfer at signing.', 'sale').map(r => r.id + ':' + r.level), ['wire_or_crypto:medium'])
  assert.deepEqual(scanWording('Seller accepts crypto.', 'sale').map(r => r.level), ['medium'])
  assert.deepEqual(scanWording('Please wire the deposit.', 'rent').map(r => r.level), ['high'])
  assert.deepEqual(scanWording('Landlord is overseas; the super shows it daily.').map(r => r.id + ':' + r.level), ['owner_away:medium'])
})

test('the database copy of the rules is generated from these, word for word', () => {
  assert.equal(sqlPattern(/\bno\b/i), '\\yno\\y')
  assert.equal(sqlPattern(/can't/), "can''t")
  const rows = sqlWordingRows()
  assert.ok(rows.length >= 20)
  for (const r of rows) assert.ok(!/\\b/.test(r), 'no \\b left: ' + r)
  // The script lives in the private cuna-security folder next to the repo
  // on Joseph's machine. Elsewhere this part is skipped.
  const sql = new URL('../../../../cuna-security/68-no-fake-listings.sql', import.meta.url)
  const test68 = new URL('../../../../cuna-security/68-no-fake-listings-test.sql', import.meta.url)
  for (const file of [sql, test68]) {
    if (!existsSync(file)) continue
    const text = readFileSync(file, 'utf8')
    for (const r of rows) assert.ok(text.includes(r), 'missing in ' + file.pathname + ': ' + r)
    for (const n of sqlNeutralSteps()) assert.ok(text.includes(n), 'missing neutral step in ' + file.pathname + ': ' + n)
    assert.ok(text.includes(`v_new_per_day constant int := ${NEW_POSTER_PER_DAY}`), 'new-poster pace in step')
  }
  if (existsSync(test68)) {
    const text = readFileSync(test68, 'utf8')
    for (const h of HONEST) assert.ok(text.includes(`'${h.replace(/'/g, "''")}'`), 'honest sentence not probed: ' + h)
  }
})

test('a match is short, and each rule says what to change in plain words', () => {
  const r = scanWording('Lovely. Send the deposit via Zelle before viewing, thank you so much for your time and interest in it.')
  assert.ok(r.every(x => x.match.length <= 60))
  for (const rule of WORDING_RULES) {
    assert.ok(rule.title && rule.fix, rule.id)
    for (const s of [rule.title, rule.fix]) {
      assert.ok(!s.includes('—'), 'no em dash: ' + s)
      assert.ok(!/\b(broker|agent)\b.*\bCuna\b|\bCuna is (a|an) (broker|agent)/i.test(s), 'Cuna is never a broker or agent')
      // Fair housing: rules are about the listing, never the people.
      assert.ok(!/\b(famil|child|kid|religio|church|disab|nationality|immigra|race|gender|age\b|student|section 8|voucher)/i.test(s), s)
    }
  }
})

test('price: a fixed floor per bedroom count, and comparables when there are enough', () => {
  assert.deepEqual(priceReasons({ listingType: 'rent', price: 1100, bedrooms: 1 }).map(r => r.id), ['price_floor'])
  assert.deepEqual(priceReasons({ listingType: 'rent', price: 1300, bedrooms: 1 }), [])
  assert.deepEqual(priceReasons({ listingType: 'rent', price: 2000, bedrooms: 6 }).map(r => r.id), ['price_floor'])
  assert.deepEqual(priceReasons({ listingType: 'sale', price: 90000, bedrooms: 0 }).map(r => r.id), ['price_floor'])
  // Seven comparables are not enough; eight are.
  const seven = [4000, 4100, 4200, 4300, 4400, 4500, 4600]
  assert.deepEqual(priceReasons({ listingType: 'rent', price: 2000, bedrooms: 2, comparables: seven }), [])
  assert.deepEqual(priceReasons({ listingType: 'rent', price: 2000, bedrooms: 2, comparables: [...seven, 4700] }).map(r => r.id), ['price_comparables'])
  assert.deepEqual(priceReasons({ listingType: 'rent', price: 3000, bedrooms: 2, comparables: [...seven, 4700] }), [])
  assert.deepEqual(priceReasons({ listingType: 'rent', price: '', bedrooms: 2 }), [])
})

test('addresses: spellings fold together, units stay apart', () => {
  assert.equal(addressKey('31-10 23rd Avenue, Apt 4B'), addressKey('31-10 23 Ave #4b'))
  assert.equal(addressKey('200 West 86th Street Unit 12'), addressKey('200 W 86 St. #12'))
  assert.notEqual(addressKey('200 W 86 St #12'), addressKey('200 W 86 St #11'))
  assert.notEqual(addressKey('200 W 86 St'), addressKey('200 E 86 St'))
  assert.deepEqual(duplicateReasons({ address: '123 East 4th Street Apt 5', posterId: 'b', live: [{ poster_id: 'a', address: '123 E 4th St #5' }] }).map(r => r.id), ['duplicate_address'])
  assert.deepEqual(duplicateReasons({ address: '123 East 4th Street Apt 5', posterId: 'a', live: [{ poster_id: 'a', address: '123 E 4th St #5' }] }), [])
  assert.equal(addressProbe('123 East 4th St'), '123 %')
  assert.equal(addressProbe('31-10 23rd Ave'), '31-10 %')
  assert.equal(addressProbe('East 4th St'), '')
})

test('photo hashes: dHash, distance and the signed number for the database', () => {
  const ramp = Array.from({ length: 72 }, (_, i) => (i % 9) * 10)        // brighter to the right: all zeros
  assert.equal(dHash(ramp), '0000000000000000')
  assert.equal(usefulHash('0000000000000000'), false)
  const zig = Array.from({ length: 72 }, (_, i) => ((i % 9) % 2 ? 0 : 100))
  const h = dHash(zig)
  assert.match(h, /^[0-9a-f]{16}$/)
  assert.equal(usefulHash(h), true)
  assert.equal(dHash([1, 2, 3]), null)
  assert.equal(hammingHex('5555555555555555', '5555555555555554'), 1)
  assert.equal(hammingHex('ffffffffffffffff', '0000000000000000'), 64)
  assert.equal(hashToBigintText('5555555555555555'), '6148914691236517205')
  assert.equal(hashToBigintText('aaaaaaaaaaaaaaaa'), (BigInt('0xaaaaaaaaaaaaaaaa') - (1n << 64n)).toString())
  assert.equal(hashToBigintText('0000000000000000'), null)
  const known = [{ hash: '5555555555555554', listingId: 'x', address: '9 Other St' }]
  assert.deepEqual(photoReasons({ newHashes: ['5555555555555555'], known, address: '1 Main St' }).map(r => r.id), ['photo_match'])
  assert.deepEqual(photoReasons({ newHashes: ['5555555555555555'], known, address: '9 Other Street' }), [], 'same address is a relisting')
  assert.deepEqual(photoReasons({ newHashes: ['aaaaaaaaaaaaaaaa'], known, address: '1 Main St' }), [])
})

test('pace: a new poster with many listings in a day, or anyone with a great many', () => {
  const now = Date.parse('2026-12-18T12:00:00Z')
  const ago = (h) => ({ created_at: new Date(now - h * 36e5).toISOString() })
  assert.deepEqual(paceReasons({ own: [], now }), [])
  assert.deepEqual(paceReasons({ own: [ago(1), ago(2)], now }), [])
  assert.deepEqual(paceReasons({ own: [ago(1), ago(2), ago(3)], now }), [], 'a new agent may upload a few at once')
  const nine = Array.from({ length: 9 }, (_, i) => ago(i / 10 + 0.1))
  assert.deepEqual(paceReasons({ own: nine, now }), [])
  assert.deepEqual(paceReasons({ own: [...nine, ago(2)], now }).map(r => r.id), ['posting_burst'])
  // An established poster (first listing a month ago) may post 25 a day.
  const old = [ago(24 * 30), ...Array.from({ length: 20 }, (_, i) => ago(i / 10))]
  assert.deepEqual(paceReasons({ own: old, now }), [])
  assert.deepEqual(paceReasons({ own: old, adding: 6, now }).map(r => r.id), ['posting_burst'])
})

test('assessListing: high blocks, medium is looked at, missing facts are not judged', () => {
  const clean = assessListing({ description: 'Sunny two bedroom.', listingType: 'rent', price: 3200, bedrooms: 2, address: '1 Main St' })
  assert.equal(clean.level, 'ok')
  const high = assessListing({ description: 'Zelle the deposit. Call 212 555 0123.', listingType: 'rent', price: 900, bedrooms: 2 })
  assert.equal(high.level, 'high')
  assert.deepEqual(high.high.map(r => r.id).sort(), ['payment_method', 'phone'])
  assert.deepEqual(high.medium.map(r => r.id), ['price_floor'])
  assert.match(blockMessage(high), /^Not posted: it names a way to send money \("Zelle"\)\. Take out/)
  const medium = assessListing({ description: 'See www.example.com', listingType: 'rent', price: 3000, bedrooms: 1, own: [] })
  assert.equal(medium.level, 'medium')
  assert.equal(blockMessage(medium), '')
  assert.equal(assessListing().level, 'ok')
})

test('what the database says is turned into the plain sentence', () => {
  assert.equal(serverRiskId({ code: 'P0001', hint: 'cuna_listing_risk:phone' }), 'phone')
  assert.equal(serverRiskId({ code: '23505', hint: null }), null)
  assert.match(serverRiskMessage({ hint: 'cuna_listing_risk:phone' }), /^Not saved: it has a phone number\. Take out the phone number/)
  assert.match(serverRiskMessage({ hint: 'cuna_listing_risk:price_band' }), /price/)
  assert.match(serverRiskMessage({ hint: 'cuna_listing_risk:refused' }), /Not saved/)
  assert.equal(serverRiskMessage({ message: 'boom' }), null)
})

// A fake Supabase client: every builder call returns itself, awaiting it
// gives the canned answer for that table.
function fakeClient(answers, rpc = {}) {
  const calls = []
  return {
    calls,
    from(table) {
      const q = { table, ops: [] }
      calls.push(q)
      const b = new Proxy({}, {
        get(_, k) {
          if (k === 'then') return (res, rej) => Promise.resolve(typeof answers[table] === 'function' ? answers[table](q) : answers[table] || { data: [] }).then(res, rej)
          return (...args) => { q.ops.push([k, ...args]); return b }
        },
      })
      return b
    },
    rpc: async (name, args) => (rpc[name] ? rpc[name](args) : { data: null, error: { code: 'PGRST202' } }),
  }
}

test('the facts loader reads only what a poster may read, and leaves out what failed', async () => {
  const client = fakeClient({
    listings: (q) => {
      const sel = q.ops.find(o => o[0] === 'select')[1]
      if (sel === 'id, price') return { data: [{ id: 'me', price: 1 }, { id: 'o1', price: 3000 }] }
      if (sel === 'id, poster_id, address') return { data: [{ id: 'o2', poster_id: 'x', address: '123 E 4th St #5' }] }
      return { error: { message: 'nope' } }
    },
  })
  const facts = await loadRiskFacts(client, { posterId: 'p', listingId: 'me', form: { address: '123 East 4th Street Apt 5', bedrooms: '2', listing_type: 'rent' }, neighborhoodName: 'East Village' })
  assert.deepEqual(facts.comparables, [3000], 'the listing itself is left out')
  assert.equal(facts.live.length, 1)
  assert.equal(facts.own, null, 'a failed read is left out, not taken as "no listings"')
  assert.deepEqual(facts.known, [])
  for (const q of client.calls) assert.equal(q.table, 'listings')
  assert.ok(client.calls.every(q => !q.ops.some(o => ['insert', 'update', 'delete', 'upsert'].includes(o[0]))))
})

test('before 68 is applied: the version is "no", hashes are not kept, a listing is not "held"', async () => {
  resetRiskSqlReady()
  const none = fakeClient({ listing_photo_hashes: { error: { code: 'PGRST205' } } })
  assert.equal(await riskSqlReady(none), false)
  assert.deepEqual(await storePhotoHashes(none, 'l', [{ index: 0, bigint: '1' }]), { stored: 0 })
  assert.equal(await listingReview(none, 'l'), null)
  resetRiskSqlReady()
  const with68 = fakeClient({ listing_photo_hashes: { error: null } }, {
    listing_risk_version: () => ({ data: 68, error: null }),
    my_listing_review: () => ({ data: [{ held: true, refused: false, reasons: ['price_floor'] }], error: null }),
  })
  assert.equal(await riskSqlReady(with68), true)
  assert.deepEqual(await storePhotoHashes(with68, 'l', [{ index: 0, bigint: '1' }, null, { index: 1, bigint: null }]), { stored: 1 })
  assert.deepEqual(await listingReview(with68, 'l'), { held: true, reasons: ['price_floor'] })
  resetRiskSqlReady()
})

test('the three posting pages run the check before anything is saved', () => {
  for (const f of ['src/pages/PostListing.jsx', 'src/pages/EditListing.jsx', 'src/pages/BulkUpload.jsx']) {
    const src = read(f)
    assert.match(src, /assessListing\(/, f)
    // The database's refusal is read by serverRiskMessage(), directly or
    // through friendlyDbError() in src/lib/friendlyError.js.
    assert.match(src, /serverRiskMessage\(|friendlyDbError\(/, f)
    assert.ok(!src.includes("from('listing_flags')"), f + ' never writes a flag')
    assert.ok(!src.includes("from('listing_review_holds')"), f + ' never writes a hold')
  }
  const post = read('src/pages/PostListing.jsx')
  assert.ok(post.indexOf('assessListing(') < post.indexOf(".insert({"), 'Post: checked before the insert')
  const edit = read('src/pages/EditListing.jsx')
  assert.ok(edit.indexOf('assessListing(') < edit.indexOf('const save = (extra)'), 'Edit: checked before the save')
})
