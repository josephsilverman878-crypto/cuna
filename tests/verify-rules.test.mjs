// Agent verification: the pure rules in src/lib/verifyRules.js.
//   npm run test:verify
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  DATASET_ID, FRANCHISE_DOMAINS, REFUSE_REASONS, emailParts, isReferralFirm, licenseKey, licenseTypeLabel, maskEmail,
  nameTokens, normKey, pickLicenseRow, proofLine, recheckCompare, recheckSourceFault, snapshotFromRow,
  surnameInMailbox, typedNameMatches, workEmailVerdict,
} from '../src/lib/verifyRules.js'

const JANE = {
  license_number: '10401234567', license_holder_name: 'PUBLIC JANE Q', license_type: 'REAL ESTATE SALESPERSON',
  business_name: 'COMPASS', business_city: 'NEW YORK', license_expiration_date: '2027-05-01T00:00:00.000',
}

test('the file is pure: one import, no import.meta, no network', () => {
  const code = readFileSync(new URL('../src/lib/verifyRules.js', import.meta.url), 'utf8')
  const imports = [...code.matchAll(/^import .* from '(.+)'$/gm)].map(m => m[1])
  assert.deepEqual(imports, ['./emailDomainCheck.js'])
  assert.ok(!/import\.meta|fetch\(|process\.env|Date\.now/.test(code))
  assert.equal(DATASET_ID, 'yg7h-zjbf')
})

test('normKey and licenseKey', () => {
  assert.equal(normKey('  Brown Harris-Stevens, LLC. '), 'BROWN HARRIS STEVENS LLC')
  assert.equal(normKey('Núñez & Co'), 'NUNEZ CO')
  assert.equal(normKey(null), '')
  assert.equal(licenseKey(' 1040-1234 567 '), '10401234567')
  assert.equal(licenseKey('10ab1234567'), '10AB1234567')
  for (const bad of ['', '1234567', '1234567890123', "10401234567'", '1040123456;', null, '10401234567 OR 1=1']) {
    assert.equal(licenseKey(bad), '', String(bad))
  }
})

test('names: typed against the State', () => {
  assert.deepEqual(nameTokens('PUBLIC JANE Q'), ['PUBLIC', 'JANE'])
  assert.ok(typedNameMatches('Jane Public', 'PUBLIC JANE Q'))
  assert.ok(typedNameMatches('jane q. public', 'PUBLIC JANE Q'))
  assert.ok(!typedNameMatches('Jane', 'PUBLIC JANE Q'), 'one word is not a name')
  assert.ok(!typedNameMatches('Jane Smith', 'PUBLIC JANE Q'))
  assert.ok(!typedNameMatches('', 'PUBLIC JANE Q'))
  assert.ok(!typedNameMatches('Jane Public', ''))
})

test('pickLicenseRow reads every row', () => {
  assert.equal(pickLicenseRow([]).status, 'not_found')
  assert.equal(pickLicenseRow(null).status, 'not_found')
  assert.equal(pickLicenseRow([{ ...JANE, license_holder_name: '', license_type: 'REAL ESTATE PRINCIPAL OFFICE' }]).status, 'office')
  assert.equal(pickLicenseRow([{ ...JANE, license_type: 'REAL ESTATE BRANCH OFFICE' }]).status, 'office')
  assert.equal(pickLicenseRow([{ ...JANE, business_name: ' ' }]).status, 'no_brokerage')
  assert.equal(pickLicenseRow([{ ...JANE, license_type: 'ASSOCIATE BROKER', business_name: '' }]).status, 'no_brokerage')
  assert.equal(pickLicenseRow([{ ...JANE, license_type: 'INDIVIDUAL BROKER', business_name: '' }]).status, 'found')
  const two = pickLicenseRow([
    { ...JANE, business_name: 'ZETA REALTY', license_expiration_date: '2026-01-01T00:00:00.000' },
    { ...JANE, license_holder_name: '', license_type: 'REAL ESTATE BRANCH OFFICE' },
    { ...JANE, business_name: 'COMPASS' },
    { ...JANE, business_name: 'ALPHA HOMES' },
  ])
  assert.equal(two.status, 'found')
  assert.equal(two.row.business_name, 'ALPHA HOMES', 'latest expiry first, then A to Z')
})

test('snapshot and labels', () => {
  assert.deepEqual(snapshotFromRow(JANE), {
    license_number: '10401234567', holder_name: 'PUBLIC JANE Q', license_type: 'REAL ESTATE SALESPERSON',
    business_name: 'COMPASS', business_key: 'COMPASS', business_city: 'NEW YORK', expires_on: '2027-05-01',
  })
  assert.equal(snapshotFromRow({ ...JANE, license_expiration_date: 'soon' }).expires_on, null)
  assert.equal(licenseTypeLabel('REAL ESTATE SALESPERSON'), 'Licensed Real Estate Salesperson')
  assert.equal(licenseTypeLabel('ASSOCIATE BROKER'), 'Licensed Associate Real Estate Broker')
  assert.equal(licenseTypeLabel('CORPORATE BROKER'), 'Licensed Real Estate Broker')
  assert.equal(licenseTypeLabel('SOMETHING ELSE'), 'Licensed')
})

test('emailParts: one address, +tag dropped, punycode, last @', () => {
  assert.deepEqual(emailParts(' JPublic+cuna@Compass.COM '), { local: 'jpublic', domain: 'compass.com' })
  assert.equal(emailParts('jane@bücher.example').domain, 'xn--bcher-kva.example')
  for (const bad of ['', 'jane', '@compass.com', 'jane@', 'jane@compass', 'a@b.com, c@d.com', 'jane @compass.com',
    'jane@compass.com/x', 'jane@x@compass.com', '<jane@compass.com>', 'jane@compass.com?x=1', '+tag@compass.com', null]) {
    assert.equal(emailParts(bad), null, String(bad))
  }
})

test('the surname rule', () => {
  const yes = (local, typed = 'Jane Public', state = 'PUBLIC JANE Q') => surnameInMailbox(local, typed, state)
  for (const ok of ['jpublic', 'jane.public', 'public', 'publicj2', 'JANE_PUBLIC']) assert.ok(yes(ok), ok)
  for (const no of ['jane', 'leasing', 'info', 'jp', 'pub', '']) assert.ok(!yes(no), no)
  // A short surname must be the whole mailbox or a whole part of it.
  assert.ok(yes('li', 'Wei Li', 'LI WEI'))
  assert.ok(yes('wei.li', 'Wei Li', 'LI WEI'))
  assert.ok(yes('li2', 'Wei Li', 'LI WEI'))
  assert.ok(!yes('lily', 'Wei Li', 'LI WEI'))
  assert.ok(!yes('leasing', 'Wei Li', 'LI WEI'))
  assert.ok(!yes('william', 'Wei Li', 'LI WEI'))
  // A typed name that is not the State's name gives no candidate from it.
  assert.ok(!yes('smith', 'Jane Smith', 'PUBLIC JANE Q'))
  assert.ok(yes('jpublic', 'Jane Smith', 'PUBLIC JANE Q'), "the State's own surname still counts")
  assert.ok(yes("jo'brien", "Jo O'Brien", 'OBRIEN JO'))
})

test('workEmailVerdict: the first rule that applies', () => {
  const snapshot = snapshotFromRow(JANE)
  const v = (address, over = {}) => workEmailVerdict({ address, typedName: 'Jane Public', snapshot: { ...snapshot, ...over } })
  assert.equal(v('nope'), 'bad_email')
  assert.equal(v('jpublic@gmail.com'), 'free_mail')
  assert.equal(v('jpublic@kw.com'), 'free_mail')
  assert.equal(v('jpublic@compass.com', { license_type: 'INDIVIDUAL BROKER' }), 'individual_broker')
  assert.equal(v('jpublic@compass.com', { business_name: 'ABC REFERRAL NETWORK LLC' }), 'referral')
  assert.equal(v('jane@compass.com'), 'surname')
  assert.equal(v('leasing@compass.com'), 'surname')
  assert.equal(v('jpublic@compass.com'), 'ok')
  assert.equal(workEmailVerdict(), 'bad_email')
  for (const d of ['kw.com', 'remax.net', 'remax.com', 'century21.com', 'bhhs.com', 'exprealty.com', 'coldwellbanker.com']) {
    assert.ok(FRANCHISE_DOMAINS.has(d), d)
  }
  assert.ok(isReferralFirm('Compass Referral LLC'))
  assert.ok(!isReferralFirm('Preferrals Realty'))
})

test('small helpers', () => {
  assert.equal(maskEmail('JPublic@compass.com'), 'j***@compass.com')
  assert.equal(maskEmail('nope'), '')
  assert.equal(proofLine('work_email', 'COMPASS'), 'Confirmed through an email address at COMPASS.')
  assert.equal(proofLine('admin', 'COMPASS'), 'A person at Cuna checked this agent.')
  assert.equal(proofLine('other'), '')
  assert.deepEqual(Object.keys(REFUSE_REASONS), ['not_on_list', 'name_mismatch', 'other_person', 'no_answer', 'owner_unconfirmed'])
})

test('re-check: compare and the source-fault rule', () => {
  const stored = { license_number: '10401234567', holder_name: 'PUBLIC JANE Q', license_type: 'REAL ESTATE SALESPERSON', business_key: 'COMPASS' }
  assert.equal(recheckCompare(stored, [JANE]), 'same')
  assert.equal(recheckCompare(stored, [{ ...JANE, business_name: 'Compass.' }]), 'same')
  assert.equal(recheckCompare(stored, [{ ...JANE, business_name: 'CORCORAN' }]), 'changed')
  assert.equal(recheckCompare(stored, [{ ...JANE, business_name: 'CORCORAN' }, JANE]), 'same')
  assert.equal(recheckCompare(stored, [{ ...JANE, license_type: 'ASSOCIATE BROKER' }]), 'changed')
  assert.equal(recheckCompare(stored, []), 'missing')
  assert.equal(recheckCompare(stored, undefined), 'missing')

  assert.equal(recheckSourceFault({ prevCount: 100000, count: 97000, checked: 5, missing: 0 }), true)
  assert.equal(recheckSourceFault({ prevCount: 100000, count: 99000, checked: 5, missing: 0 }), false)
  assert.equal(recheckSourceFault({ prevCount: null, count: 10, checked: 5, missing: 5 }), false, 'too few to judge')
  assert.equal(recheckSourceFault({ prevCount: null, count: 10, checked: 20, missing: 2 }), true)
  assert.equal(recheckSourceFault({ prevCount: null, count: 10, checked: 20, missing: 1 }), false)
})
