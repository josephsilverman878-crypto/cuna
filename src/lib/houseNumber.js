// The building number of a typed address, and whether the address lookup
// came back with the SAME building. Pure: no imports, loads in plain Node
// (tests/posting-geocode.test.mjs).
//
// Why this exists: the lookup (NYC GeoSearch) always returns its best guess.
// Ask it for "9999 9th Street" and it answers "127 9 Street". Pinning a
// listing to a building the poster never typed is worse than no pin, so a
// match only counts when its number is the number that was typed.
//
// New York numbers come in a few shapes, and each is allowed for:
//   123            plain
//   12A, 123 1/2   a letter or a half after the number
//   30-15          Queens: the hyphen is part of ONE number ("3015" is the same)
//   123-125        elsewhere: a building that spans several numbers

const NUMBER = /^\s*(\d+)\s*-\s*(\d+)([A-Za-z])?(?=\s|,|$)|^\s*(\d+)(?:\s*([A-Za-z])|\s+(1\/2))?(?=\s|,|$)/

// The parts of a building number: { first, second, suffix } (second is the
// part after a hyphen, when there is one), or null when the text does not
// start with a number.
export function parseHouseNumber(text) {
  const m = NUMBER.exec(String(text ?? ''))
  if (!m) return null
  if (m[1] !== undefined) return { first: m[1], second: m[2], suffix: (m[3] || '').toUpperCase() }
  return { first: m[4], second: null, suffix: (m[5] || m[6] || '').toUpperCase() }
}

// The building number at the start of a typed street address, as typed
// ("30-15", "12A", "123 1/2"), or '' when the address does not start with
// one ("One Penn Plaza").
export function typedHouseNumber(address) {
  const text = String(address ?? '')
  // "12 A Street" is number 12 on A Street, not building 12A.
  const spacedLetter = /^\s*\d+\s+[A-Za-z]\s/.test(text)
  const m = (spacedLetter ? /^\s*(\d+)(?=\s)/ : NUMBER).exec(text)
  return m ? m[0].trim().replace(/\s*-\s*/, '-').replace(/\s+/g, ' ') : ''
}

const digits = (n) => String(parseInt(n, 10))
const joined = (p) => digits(p.first) + (p.second === null ? '' : p.second)

// A suffix on one side only ("12A" typed, "12" found) is the same lot. Two
// different suffixes ("12A" and "12B") are two buildings.
function suffixOk(a, b) {
  return !a.suffix || !b.suffix || a.suffix === b.suffix
}

// Does the number the lookup found (`matched`) stand for the building number
// that was typed (`typed`)? `queens` says the match is in Queens, where a
// hyphenated number is one number and never a span.
export function houseNumbersMatch(typed, matched, { queens = false } = {}) {
  const a = parseHouseNumber(typed)
  const b = parseHouseNumber(matched)
  if (!a || !b) return false
  if (!suffixOk(a, b)) return false
  // The same number, with or without the hyphen: "30-15" and "3015".
  if (joined(a) === joined(b)) return true
  if (queens) return false
  // A span on one side and a plain number on the other: inside the span.
  const span = a.second !== null ? a : b.second !== null ? b : null
  const plain = span === a ? b : a
  if (!span || plain.second !== null) return false
  const low = parseInt(span.first, 10), high = parseInt(span.second, 10), n = parseInt(plain.first, 10)
  return low < high && n >= low && n <= high
}

// The first lookup result that is the typed building. features are GeoSearch
// features; one counts only when it has a house number and a point.
//   { feature }             the building that was typed
//   { feature: null, near } no such building; near is the closest guess, for the message
export function pickBuilding(features, address) {
  const list = (Array.isArray(features) ? features : []).filter(f => f?.properties?.housenumber && f?.geometry?.coordinates)
  const typed = typedHouseNumber(address)
  // No number typed ("One Penn Plaza"): nothing to compare, take the best match as before.
  if (!typed) return { feature: list[0] || null, near: null, typed }
  const feature = list.find(f => houseNumbersMatch(typed, f.properties.housenumber, { queens: /queens/i.test(f.properties.borough || '') }))
  return { feature: feature || null, near: feature ? null : (list[0] || null), typed }
}
