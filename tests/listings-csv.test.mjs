// Bulk upload by CSV (src/lib/csvListings.js): a fee typed as words is refused
// and never saved as "no fee", dates are real dates, and a clean row still
// passes. Plus the words a lead card uses for a buyer (src/lib/leadWords.js).
// Plain Node, no network.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { templateCsv, parseCsv, validateRow, rowToInsert, readMoney, readDate, readOtherFees, CSV_COLUMNS } from '../src/lib/csvListings.js'
import { cleanOtherFees } from '../src/components/post/formHelpers.js'
import { leadWords } from '../src/lib/leadWords.js'

const TODAY = new Date(2026, 11, 17)
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

function row(over = {}) {
  return {
    _line: 2,
    address: '342 9th Street #3', city: 'Brooklyn', zip_code: '11215', listing_type: 'rent', property_type: '',
    price: '3400', bedrooms: '1', bathrooms: '1', sqft: '650',
    description: 'Sunny one-bedroom with a renovated kitchen.',
    pets_policy: 'cats_only', available_date: '2027-01-15',
    security_deposit: '3400', application_fee: '20', move_in_fee: '0',
    lease_term_months: '12', months_free: '0', amenities: 'Laundry|Dishwasher',
    photo_urls: 'https://example.com/1.jpg|https://example.com/2.jpg|https://example.com/3.jpg',
    common_charges: '', maintenance: '', monthly_taxes: '',
    ...over,
  }
}
const check = (over) => validateRow(row(over), TODAY)

test('the template itself parses to one clean row', () => {
  const { header, records } = parseCsv(templateCsv())
  assert.deepEqual(header, CSV_COLUMNS.map(c => c.key))
  assert.equal(records.length, 1, 'the help row is dropped')
  assert.equal(records[0]._line, 3)
  assert.deepEqual(validateRow(records[0], TODAY).errors, [])
})

test('a clean rental row has no problems and keeps its fees', () => {
  const r = check()
  assert.deepEqual(r.errors, [])
  const ins = rowToInsert(r, 'poster-1', null, null)
  assert.equal(ins.security_deposit, 3400)
  assert.equal(ins.application_fee, 20)
  assert.equal(ins.move_in_fee, 0)
  assert.equal(ins.available_date, '2027-01-15')
})

test('a fee typed as words is refused with a plain reason, never saved as empty', () => {
  for (const key of ['security_deposit', 'application_fee', 'move_in_fee']) {
    const r = check({ [key]: 'one month' })
    const hit = r.errors.filter(e => e.startsWith(key + ':'))
    assert.equal(hit.length, 1, key)
    assert.match(hit[0], /"one month" is words, not a number/)
    assert.match(hit[0], /like 3400, or 0 if there is none/)
  }
  assert.match(check({ security_deposit: "first month's rent" }).errors.join('\n'), /security_deposit: "first month's rent" is words/)
  assert.match(check({ move_in_fee: 'none' }).errors.join('\n'), /move_in_fee: "none" is words/)
  assert.match(check({ application_fee: 'N/A' }).errors.join('\n'), /application_fee: "N\/A" is words/)
})

test('other unreadable fees are refused too', () => {
  assert.match(check({ move_in_fee: '-50' }).errors.join('\n'), /move_in_fee: "-50" is below zero/)
  assert.match(check({ application_fee: '20-50' }).errors.join('\n'), /application_fee: "20-50" is not a number we can read/)
  assert.match(check({ application_fee: '1,00' }).errors.join('\n'), /application_fee: "1,00" is not a number we can read/)
  assert.match(check({ application_fee: '20.555' }).errors.join('\n'), /not a number we can read/)
})

test('a fee written with a dollar sign or commas is read as what it says', () => {
  const r = check({ security_deposit: '$3,400', application_fee: '$20.00', move_in_fee: ' 0 ' })
  assert.deepEqual(r.errors, [])
  const ins = rowToInsert(r, 'p', null, null)
  assert.equal(ins.security_deposit, 3400)
  assert.equal(ins.application_fee, 20)
  assert.equal(ins.move_in_fee, 0)
})

test('readMoney', () => {
  assert.deepEqual(readMoney(''), { value: '', problem: null })
  assert.deepEqual(readMoney(undefined), { value: '', problem: null })
  assert.deepEqual(readMoney('0'), { value: '0', problem: null })
  assert.deepEqual(readMoney('1,250,000'), { value: '1250000', problem: null })
  assert.equal(readMoney('one month').problem, 'words')
  assert.equal(readMoney('1 month').problem, 'words')
  assert.equal(readMoney('-1').problem, 'negative')
  assert.equal(readMoney('3 400').problem, 'format')
})

test('an empty fee on a rental is still "required" (FARE Act), and 0 is an answer', () => {
  const r = check({ move_in_fee: '' })
  assert.ok(r.errors.includes('move_in_fee is required'))
  assert.deepEqual(check({ security_deposit: '0', application_fee: '0', move_in_fee: '0' }).errors, [])
})

test('no row with a fee problem can reach the insert as an empty fee', () => {
  for (const bad of ['one month', 'TBD', '-5', '1 month rent', '$']) {
    const r = check({ application_fee: bad })
    assert.ok(r.errors.length > 0, bad + ' must be refused')
  }
})

test('a sale row: its monthly costs are checked the same way, rental fees are not asked for', () => {
  const sale = { listing_type: 'sale', property_type: 'condo', price: '950000', security_deposit: '', application_fee: '', move_in_fee: '' }
  const ok = check({ ...sale, common_charges: '$1,150', monthly_taxes: '800' })
  assert.deepEqual(ok.errors, [])
  const ins = rowToInsert(ok, 'p', null, null)
  assert.equal(ins.common_charges, 1150)
  assert.equal(ins.monthly_taxes, 800)
  assert.equal(ins.security_deposit, null)
  assert.match(check({ ...sale, maintenance: 'about 900' }).errors.join('\n'), /maintenance: "about 900" is words/)
})

test('dates: a real YYYY-MM-DD passes, a spreadsheet M/D/YYYY is read, the rest is refused', () => {
  assert.deepEqual(check({ available_date: '' }).errors, [])
  assert.deepEqual(check({ available_date: '2026-12-01' }).errors, [])
  const us = check({ available_date: '1/5/2027' })
  assert.deepEqual(us.errors, [])
  assert.equal(us.form.available_date, '2027-01-05')
  assert.match(check({ available_date: '2026-02-30' }).errors.join('\n'), /available_date: "2026-02-30" is not a day on the calendar/)
  assert.match(check({ available_date: '2026-13-01' }).errors.join('\n'), /not a day on the calendar/)
  assert.match(check({ available_date: '13/40/2026' }).errors.join('\n'), /not a day on the calendar/)
  assert.match(check({ available_date: 'January 1' }).errors.join('\n'), /available_date: "January 1" is not a date we can read\. Write it as YYYY-MM-DD, like 2026-12-01\./)
  assert.match(check({ available_date: 'ASAP' }).errors.join('\n'), /not a date we can read/)
  assert.match(check({ available_date: '1/5/27' }).errors.join('\n'), /not a date we can read/)
  assert.match(check({ available_date: '2062-01-01' }).errors.join('\n'), /more than two years away\. Check the year\./)
  assert.match(check({ available_date: '1926-12-01' }).errors.join('\n'), /too long ago\. Check the year\./)
})

test('readDate', () => {
  assert.deepEqual(readDate('2028-02-29', TODAY), { value: '2028-02-29', problem: null })
  assert.equal(readDate('2027-02-29', TODAY).problem, 'not_real')
  assert.deepEqual(readDate('2028-12-17', TODAY), { value: '2028-12-17', problem: null })
  assert.equal(readDate('2028-12-18', TODAY).problem, 'too_far')
  assert.deepEqual(readDate('2026-1-5', TODAY), { value: '2026-01-05', problem: null })
  assert.deepEqual(readDate('2025-06-01', TODAY).problem, null, 'a past date means available now')
})

test('lease term and free months must be numbers', () => {
  assert.ok(check({ lease_term_months: 'twelve' }).errors.includes('lease_term_months must be a whole number from 1 to 36'))
  assert.ok(check({ lease_term_months: '12.5' }).errors.includes('lease_term_months must be a whole number from 1 to 36'))
  assert.ok(check({ months_free: 'one' }).errors.some(e => e.startsWith('months_free must be a number')))
  assert.deepEqual(check({ months_free: '1.5' }).errors, [])
})

test('the rules a row already had still hold', () => {
  assert.ok(check({ city: 'Hoboken' }).errors.includes('city must be a New York City borough'))
  assert.ok(check({ pets_policy: 'dogs' }).errors.includes('pets_policy must be allowed, cats_only or none'))
  assert.ok(check({ photo_urls: 'https://example.com/1.jpg' }).errors.some(e => /at least 3 photos/.test(e)))
  assert.ok(check({ security_deposit: '9000' }).errors.some(e => /caps the security deposit/.test(e)))
  assert.ok(check({ description: 'No vouchers.' }).errors.some(e => /fair housing/.test(e)))
  assert.ok(check({ description: 'Quiet adults preferred.' }).errors.some(e => /fair housing/.test(e)))
})

test('each row keeps its line number in the file, which the page prints', () => {
  const csv = templateCsv().trimEnd() + '\n' + '10 Main St,Queens,11101,rent,,2500,1,1,,,none,,one month,0,0,12,0,,https://e.com/1.jpg|https://e.com/2.jpg|https://e.com/3.jpg,,,\n'
  const { records } = parseCsv(csv)
  assert.deepEqual(records.map(r => r._line), [3, 4])
  assert.match(validateRow(records[1], TODAY).errors.join('\n'), /security_deposit: "one month" is words/)
  const page = read('src/pages/BulkUpload.jsx')
  assert.match(page, /data-label="Row">\{r\.rec\._line\}/)
  assert.match(page, /A fee written in words, like "one month", is not accepted\./)
})

test('no application-fee cap is enforced (the figure is unconfirmed)', () => {
  assert.deepEqual(check({ application_fee: '500' }).errors, [])
})

test('a buyer is called a buyer on a lead card', () => {
  assert.deepEqual(leadWords('sale'), { who: 'Buyer', application: 'Application (shared by the buyer)' })
  assert.deepEqual(leadWords('rent'), { who: 'Renter', application: 'Rental application (shared by the renter)' })
  assert.equal(leadWords(undefined).who, 'Renter')
  const inbox = read('src/components/LeadInbox.jsx')
  assert.match(inbox, /leadWords\(forSale\[lead\.listing_id\] \? 'sale' : 'rent'\)/)
  assert.ok(!inbox.includes("|| 'Renter'"))
  assert.ok(!inbox.includes('Rental application (shared by the renter)'))
  const detail = read('src/pages/ListingDetail.jsx')
  // Cuna has no "buyer account" to send a poster to, so the page does not name one.
  assert.ok(!/buyer accounts/i.test(detail))
  // A buyer is never told to get a "renter account": the words name the
  // account that posts listings, for a rental and a sale alike.
  assert.ok(!/renter accounts/i.test(detail))
  assert.match(detail, /const POSTER_CANT = \(what\) => `Posting accounts can't \$\{what\}`/)
  assert.match(detail, /toast\.error\(POSTER_CANT\('request tours'\)\)/)
  assert.match(detail, /toast\.error\(POSTER_CANT\('ask questions'\)\)/)
  const bar = read('src/components/listing/detail/StickyActionBar.jsx')
  assert.match(bar, /listing\.listing_type === 'sale' \? 'Buyers' : 'Renters'/)
  assert.ok(!/for renter accounts/.test(bar))
  // With no action to offer, the bar is not pinned over the page, at any
  // width (there is no card on a wide window any more). Never for the owner
  // (Edit Cuna).
  assert.match(bar, /viewer === 'other' && !isOwner \? ' ld-actions-none' : ''/)
  const ldCss = read('src/styles/pages/listing.css')
  assert.match(ldCss, /\n\.ld-actions\.ld-actions-none \{ display: none; \}/)
  assert.doesNotMatch(ldCss, /\.ld-actions\.ld-actions-none \{ display: flex; \}/)
  const post = read('src/pages/PostListing.jsx')
  assert.ok(!/>Nice work\. Renters can find/.test(post), 'a sale is found by buyers')
})

// Found in review.
test('the price is read like a fee: "$3,200" is 3200, and an unreadable one gets one plain reason', () => {
  assert.deepEqual(check({ price: '$3,400' }).errors, [])
  assert.equal(check({ price: '3,400.00' }).form.price, '3400')
  assert.deepEqual(check({ price: 'call for price' }).errors, ['price: "call for price" is not a number we can read. Write the price in dollars, like 3400.'])
  assert.deepEqual(check({ price: '3400/mo' }).errors.filter(e => /price/i.test(e)).length, 1)
  assert.ok(check({ price: '' }).errors.includes('price is required'))
})

test('cents are refused, never rounded or sent to the database as a decimal', () => {
  assert.deepEqual(readMoney('20.50'), { value: '20.50', problem: 'cents' })
  assert.deepEqual(readMoney('$3,400.00'), { value: '3400', problem: null })
  assert.deepEqual(readMoney('20.0'), { value: '20', problem: null })
  assert.match(check({ application_fee: '20.50' }).errors.join('\n'), /application_fee: "20.50" has cents\. Write whole dollars, like 20\./)
  assert.match(check({ price: '3400.75' }).errors.join('\n'), /price: "3400.75" has cents/)
  const row = rowToInsert(check({ security_deposit: '$3,400.00', application_fee: '20.00' }), 'p1', null, null)
  assert.equal(row.security_deposit, 3400)
  assert.equal(row.application_fee, 20)
  assert.ok(Number.isInteger(row.price))
})

test('the Row number is the line of the file, blank lines and multi-line cells included', () => {
  const head = 'address,city,price'
  const { records } = parseCsv(head + '\n1 A St,Queens,1\n\n2 B St,Queens,2\r\n"3 C St\nrear",Queens,3\n4 D St,Queens,4\n')
  assert.deepEqual(records.map(r => [r.address.split('\n')[0], r._line]), [['1 A St', 2], ['2 B St', 4], ['3 C St', 5], ['4 D St', 7]])
})

// ---------------------------------------------------------------- other fees (FARE Act)
test('other fees: name:amount with |, saved in the same shape as the single form', () => {
  const r = check({ other_fees: 'Amenity fee:50| Pet fee : $25 ' })
  assert.deepEqual(r.errors, [])
  const ins = rowToInsert(r, 'p', null, null)
  assert.deepEqual(ins.other_fees, [{ description: 'Amenity fee', amount: 50 }, { description: 'Pet fee', amount: 25 }])
  assert.deepEqual(ins.other_fees, cleanOtherFees([{ description: 'Amenity fee', amount: '50' }, { description: 'Pet fee', amount: '25' }]))
  // An empty cell, or no column at all (an older file), is no other fees.
  assert.deepEqual(rowToInsert(check({ other_fees: '' }), 'p', null, null).other_fees, [])
  const old = row(); delete old.other_fees
  assert.deepEqual(rowToInsert(validateRow(old, TODAY), 'p', null, null).other_fees, [])
  // 0 is an answer; a colon inside the name is kept.
  assert.deepEqual(readOtherFees('Key fob: replacement:0').fees, [{ description: 'Key fob: replacement', amount: 0 }])
  assert.deepEqual(readOtherFees('Amenity fee:1,200').fees, [{ description: 'Amenity fee', amount: 1200 }])
})

test('other fees: a fee in words, without an amount or without a name is refused, never saved as $0', () => {
  for (const bad of ['Amenity fee', 'Amenity fee:', 'Amenity fee:one month', ':50', 'Amenity fee:-5', 'Amenity fee:20.50']) {
    const r = check({ other_fees: bad })
    assert.ok(r.errors.some(e => e.startsWith('other_fees:')), bad)
  }
  // A good fee next to a bad one: the row is still refused.
  assert.ok(check({ other_fees: 'Pet fee:25|Gym:TBD' }).errors.length > 0)
  assert.ok(readOtherFees('x'.repeat(81) + ':5').problems.length === 1)
})

test('other fees: a broker fee paid by the renter is refused (FARE Act)', () => {
  for (const bad of ['Broker fee:3000', 'Brokerage fee:100', 'Commission:2000', "Finder's fee:500", 'BROKER:1']) {
    const msg = check({ other_fees: bad }).errors.join('\n')
    assert.match(msg, /looks like a broker fee/, bad)
  }
})

test('other fees: rentals only; a filled cell on a sale is refused, not dropped', () => {
  const sale = { listing_type: 'sale', property_type: 'condo', price: '850000', security_deposit: '', application_fee: '', move_in_fee: '', lease_term_months: '', months_free: '', common_charges: '500', monthly_taxes: '400' }
  assert.deepEqual(check(sale).errors, [])
  assert.deepEqual(rowToInsert(check(sale), 'p', null, null).other_fees, [])
  assert.match(check({ ...sale, other_fees: 'Amenity fee:50' }).errors.join('\n'), /other fees are for rentals/)
})

test('the template has an other_fees column, explained, and the page names it', () => {
  const col = CSV_COLUMNS.find(c => c.key === 'other_fees')
  assert.ok(col && !col.required)
  assert.match(col.help, /name:amount/)
  assert.ok(read('src/pages/BulkUpload.jsx').includes('other_fees column'))
})
