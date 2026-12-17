// The address lookup must come back with the building that was typed, not a
// neighbour (src/lib/houseNumber.js). No network.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { boroughOf, houseNumbersMatch, parseHouseNumber, pickBuilding, spanStartAddress, typedHouseNumber } from '../src/lib/houseNumber.js'

const feature = (housenumber, extra = {}) => ({
  properties: { housenumber, label: `${housenumber} 9 Street, Brooklyn, NY, USA`, borough: 'Brooklyn', ...extra },
  geometry: { coordinates: [-73.99, 40.67] },
})

test('the building number is read from the start of what was typed', () => {
  assert.equal(typedHouseNumber('9999 9th Street'), '9999')
  assert.equal(typedHouseNumber('  123 Main St, Apt 4B'), '123')
  assert.equal(typedHouseNumber('30-15 31st Ave'), '30-15')
  assert.equal(typedHouseNumber('30 - 15 31st Ave'), '30-15')
  assert.equal(typedHouseNumber('123-125 Court St'), '123-125')
  assert.equal(typedHouseNumber('12A Main St'), '12A')
  assert.equal(typedHouseNumber('12a Main St'), '12a')
  assert.equal(typedHouseNumber('123 1/2 Main St'), '123 1/2')
  assert.equal(typedHouseNumber('350 5th Ave'), '350')
  assert.equal(typedHouseNumber('12, Main St'), '12')
})

test('a street name is never mistaken for a building number or a letter suffix', () => {
  assert.equal(typedHouseNumber('12 A Street'), '12', 'number 12 on A Street')
  assert.equal(typedHouseNumber('12 E 4th St'), '12')
  assert.equal(typedHouseNumber('5th Avenue'), '')
  assert.equal(typedHouseNumber('One Penn Plaza'), '')
  assert.equal(typedHouseNumber(''), '')
  assert.equal(typedHouseNumber(null), '')
  assert.equal(parseHouseNumber('9th Street'), null)
})

test('the same number matches, a different one does not', () => {
  assert.equal(houseNumbersMatch('127', '127'), true)
  assert.equal(houseNumbersMatch('9999', '127'), false, 'the case from the audit')
  assert.equal(houseNumbersMatch('127', '0127'), true)
  assert.equal(houseNumbersMatch('12', '120'), false)
  assert.equal(houseNumbersMatch('', '127'), false)
  assert.equal(houseNumbersMatch('127', ''), false)
  assert.equal(houseNumbersMatch('127', undefined), false)
})

test('Queens: the hyphen is part of one number, with or without it', () => {
  assert.equal(houseNumbersMatch('30-15', '30-15', { queens: true }), true)
  assert.equal(houseNumbersMatch('3015', '30-15', { queens: true }), true)
  assert.equal(houseNumbersMatch('30-15', '3015', { queens: true }), true)
  assert.equal(houseNumbersMatch('30-15', '30-17', { queens: true }), false)
  assert.equal(houseNumbersMatch('30-15', '31-15', { queens: true }), false)
  // In Queens "30-45" is never read as "30 to 45".
  assert.equal(houseNumbersMatch('30-45', '36', { queens: true }), false)
  assert.equal(houseNumbersMatch('36', '30-45', { queens: true }), false)
  assert.equal(houseNumbersMatch('30', '30-15', { queens: true }), false)
})

test('outside Queens a number inside a span the lookup knows is that building', () => {
  assert.equal(houseNumbersMatch('123', '123-125'), true)
  assert.equal(houseNumbersMatch('124', '123-125'), true)
  assert.equal(houseNumbersMatch('127', '123-125'), false)
  assert.equal(houseNumbersMatch('123-125', '123-125'), true)
  assert.equal(houseNumbersMatch('123-125', '123-127'), false)
  // "30-15" is not a span (it would run backwards), so only the whole number matches.
  assert.equal(houseNumbersMatch('30-15', '20'), false)
})

// Found in review: "123-125 West 4th Street" came back as 125 West 123rd Street,
// and 125 is "inside" 123-125, so a listing was pinned in Harlem.
test('a typed span never matches a plain number; its first number is looked up instead', () => {
  assert.equal(houseNumbersMatch('123-125', '125'), false)
  assert.equal(houseNumbersMatch('123-125', '124'), false)
  assert.equal(houseNumbersMatch('123-125', '123'), false)
  assert.equal(houseNumbersMatch('15-30', '20'), false, 'a Queens number is not "15 to 30" on a Brooklyn guess')
  assert.equal(pickBuilding([feature('125', { label: '125 WEST 123 STREET, Manhattan', borough: 'Manhattan' })], '123-125 West 4th Street').feature, null)
  assert.equal(pickBuilding([feature('20')], '15-30 Main St', { borough: 'Queens' }).feature, null)
  assert.equal(spanStartAddress('123-125 West 4th Street'), '123 West 4th Street')
  assert.equal(spanStartAddress('123 - 125 Court St, Apt 2', { borough: 'Brooklyn' }), '123 Court St, Apt 2')
  assert.equal(spanStartAddress('123-125A Court St'), '123 Court St')
  assert.equal(spanStartAddress('30-15 31st Ave'), '', 'runs backwards: one Queens number, not a span')
  assert.equal(spanStartAddress('15-30 Main St', { borough: 'Queens' }), '', 'never in Queens')
  assert.equal(spanStartAddress('123 Court St'), '')
  assert.equal(spanStartAddress(''), '')
  assert.equal(pickBuilding([feature('123')], spanStartAddress('123-125 Court St')).feature.properties.housenumber, '123')
})

test('the match must be in the borough that was chosen', () => {
  assert.equal(boroughOf('Bronx'), 'Bronx')
  assert.equal(boroughOf(' the bronx '), 'Bronx')
  assert.equal(boroughOf('Staten Island'), 'Staten Island')
  assert.equal(boroughOf('New York'), '', 'an older listing: no borough to hold the match to')
  assert.equal(boroughOf('Astoria'), '')
  assert.equal(boroughOf(''), '')
  const esb = feature('350', { label: '350 5 AVENUE, New York, NY, USA', borough: 'Manhattan' })
  const wrong = pickBuilding([esb], '350 5th Ave', { borough: 'Bronx' })
  assert.equal(wrong.feature, null)
  assert.equal(wrong.elsewhere, esb)
  assert.equal(wrong.near, null)
  assert.equal(pickBuilding([esb], '350 5th Ave', { borough: 'Manhattan' }).feature, esb)
  assert.equal(pickBuilding([esb], '350 5th Ave').feature, esb, 'no borough chosen: as before')
  // The right borough further down the list wins.
  const bx = feature('350', { borough: 'Bronx' })
  assert.equal(pickBuilding([esb, bx], '350 5th Ave', { borough: 'Bronx' }).feature, bx)
  const astoria = feature('30-15', { borough: 'Queens' })
  assert.equal(pickBuilding([astoria], '30-15 31st Ave', { borough: 'Brooklyn' }).feature, null)
  assert.equal(pickBuilding([astoria], '30-15 31st Ave', { borough: 'Queens' }).feature, astoria)
})

test('a number in a shape the pattern does not know is still checked', () => {
  assert.equal(typedHouseNumber('9999-B 9th Street'), '9999')
  assert.equal(typedHouseNumber('123-B Main St'), '123')
  assert.equal(typedHouseNumber('123B-125 Main'), '123')
  assert.equal(typedHouseNumber('1st Avenue'), '')
  assert.equal(pickBuilding([feature('1250', { label: '1250 B 9 STREET, Queens' })], '9999-B 9th Street').feature, null)
})

test('a letter or a half after the number', () => {
  assert.equal(houseNumbersMatch('12A', '12A'), true)
  assert.equal(houseNumbersMatch('12a', '12A'), true)
  assert.equal(houseNumbersMatch('12A', '12'), true, 'the lookup often knows the lot without the letter')
  assert.equal(houseNumbersMatch('12', '12A'), true)
  assert.equal(houseNumbersMatch('12A', '12B'), false)
  assert.equal(houseNumbersMatch('12A', '14A'), false)
  assert.equal(houseNumbersMatch('123 1/2', '123'), true)
  assert.equal(houseNumbersMatch('123 1/2', '123 1/2'), true)
  assert.equal(houseNumbersMatch('123 1/2', '125'), false)
  assert.equal(houseNumbersMatch('30-15A', '30-15', { queens: true }), true)
})

test('pickBuilding refuses the nearest guess and keeps it only for the message', () => {
  const wrong = pickBuilding([feature('127')], '9999 9th Street')
  assert.equal(wrong.feature, null)
  assert.equal(wrong.near.properties.housenumber, '127')
  assert.equal(wrong.typed, '9999')
  // The right building further down the list is the one used.
  const later = pickBuilding([feature('127'), feature('9999')], '9999 9th Street')
  assert.equal(later.feature.properties.housenumber, '9999')
  assert.equal(later.near, null)
  // Queens is read from the match itself.
  const queens = pickBuilding([feature('30-15', { borough: 'Queens' })], '3015 31st Ave')
  assert.equal(queens.feature.properties.housenumber, '30-15')
  assert.equal(pickBuilding([feature('36', { borough: 'Queens' })], '30-45 31st Ave').feature, null)
})

test('pickBuilding: results with no number or no point never count; no number typed keeps the old rule', () => {
  const street = { properties: { label: '9 Street, Brooklyn' }, geometry: { coordinates: [0, 0] } }
  const noPoint = { properties: { housenumber: '127' } }
  assert.equal(pickBuilding([street, noPoint], '127 9th Street').feature, null)
  assert.equal(pickBuilding([street, noPoint], '127 9th Street').near, null)
  assert.equal(pickBuilding([], '127 9th Street').feature, null)
  assert.equal(pickBuilding(null, '127 9th Street').feature, null)
  const named = pickBuilding([street, feature('1')], 'One Penn Plaza')
  assert.equal(named.feature.properties.housenumber, '1')
})

test('geocode.js uses the check and says what to look at', () => {
  const src = readFileSync(new URL('../src/lib/geocode.js', import.meta.url), 'utf8')
  assert.match(src, /pickBuilding\(features, fields\.address, \{ borough \}\)/)
  assert.match(src, /'wrong_borough'/)
  assert.match(src, /spanStartAddress\(fields\.address, \{ borough \}\)/)
  assert.match(src, /'wrong_number'/)
  assert.match(src, /We could not find building number/)
  assert.match(src, /Check the building number and the street name\./)
  assert.ok(!/features\.find\(f => f\?\.properties\?\.housenumber/.test(src), 'the first result with any number is no longer taken')
})
