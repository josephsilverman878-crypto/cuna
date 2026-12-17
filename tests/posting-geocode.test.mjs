// The address lookup must come back with the building that was typed, not a
// neighbour (src/lib/houseNumber.js). No network.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { houseNumbersMatch, parseHouseNumber, pickBuilding, typedHouseNumber } from '../src/lib/houseNumber.js'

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

test('outside Queens a span of numbers covers the numbers inside it', () => {
  assert.equal(houseNumbersMatch('123-125', '123'), true)
  assert.equal(houseNumbersMatch('123-125', '125'), true)
  assert.equal(houseNumbersMatch('123-125', '124'), true)
  assert.equal(houseNumbersMatch('123', '123-125'), true)
  assert.equal(houseNumbersMatch('123-125', '127'), false)
  assert.equal(houseNumbersMatch('127', '123-125'), false)
  assert.equal(houseNumbersMatch('123-125', '123-125'), true)
  assert.equal(houseNumbersMatch('123-125', '123-127'), false)
  // "30-15" is not a span (it would run backwards), so only the whole number matches.
  assert.equal(houseNumbersMatch('30-15', '20'), false)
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
  assert.match(src, /pickBuilding\(features, fields\.address\)/)
  assert.match(src, /'wrong_number'/)
  assert.match(src, /We could not find building number/)
  assert.match(src, /Check the building number and the street name\./)
  assert.ok(!/features\.find\(f => f\?\.properties\?\.housenumber/.test(src), 'the first result with any number is no longer taken')
})
