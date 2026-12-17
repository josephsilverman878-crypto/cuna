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
  if (m) return m[0].trim().replace(/\s*-\s*/, '-').replace(/\s+/g, ' ')
  // A shape the pattern does not know ("9999-B 9th Street", "123B-125 Main"):
  // the digits it starts with are still the building number, so the check is
  // not skipped. "5th Avenue" and "1st Ave" start with a street name, not a number.
  const loose = /^\s*(\d+)(?=[^A-Za-z0-9]|[A-Za-z]\s*-)/.exec(text)
  return loose ? loose[1] : ''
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
//
// A span that was TYPED ("123-125") never matches a plain number here: the
// lookup reads "123-125 West 4th Street" as 125 West 123rd Street, and 125 is
// inside the span. The caller looks the span's first number up instead
// (spanStartAddress below) and compares plain numbers.
export function houseNumbersMatch(typed, matched, { queens = false } = {}) {
  const a = parseHouseNumber(typed)
  const b = parseHouseNumber(matched)
  if (!a || !b) return false
  if (!suffixOk(a, b)) return false
  // The same number, with or without the hyphen: "30-15" and "3015".
  if (joined(a) === joined(b)) return true
  if (queens) return false
  // The lookup knows the building as a span and a number inside it was typed.
  if (a.second !== null || b.second === null) return false
  const low = parseInt(b.first, 10), high = parseInt(b.second, 10), n = parseInt(a.first, 10)
  return low < high && n >= low && n <= high
}

// The borough a typed city stands for, in the lookup's own spelling, or ''
// when it does not name one ("New York" on an older listing, or nothing).
const BOROUGH_NAMES = { manhattan: 'Manhattan', brooklyn: 'Brooklyn', queens: 'Queens', bronx: 'Bronx', 'the bronx': 'Bronx', 'staten island': 'Staten Island' }
export function boroughOf(city) {
  return BOROUGH_NAMES[String(city ?? '').trim().toLowerCase()] || ''
}
const sameBorough = (f, borough) => String(f?.properties?.borough || '').trim().toLowerCase() === borough.toLowerCase()

// "123-125 Court St" -> "123 Court St": the address to look up when a span of
// numbers was typed. '' when the number is not a span: a plain number, a
// number that would run backwards ("30-15"), or anything in Queens, where the
// hyphen is part of one number.
export function spanStartAddress(address, { borough = '' } = {}) {
  if (borough === 'Queens') return ''
  const text = String(address ?? '')
  const m = /^\s*(\d+)\s*-\s*(\d+)[A-Za-z]?(?=\s|,|$)/.exec(text)
  if (!m || parseInt(m[1], 10) >= parseInt(m[2], 10)) return ''
  return (m[1] + text.slice(m[0].length)).trim()
}

// The first lookup result that is the typed building. features are GeoSearch
// features; one counts only when it has a house number and a point.
// `borough` is the borough the poster chose (boroughOf), or '' for no choice.
//   { feature }                  the building that was typed
//   { feature: null, near }      no such building; near is the closest guess, for the message
//   { feature: null, elsewhere } that number exists, but only in another borough
export function pickBuilding(features, address, { borough = '' } = {}) {
  const list = (Array.isArray(features) ? features : []).filter(f => f?.properties?.housenumber && f?.geometry?.coordinates)
  const typed = typedHouseNumber(address)
  // No number typed ("One Penn Plaza"): nothing to compare, take the best match as before.
  if (!typed) return { feature: list[0] || null, near: null, elsewhere: null, typed }
  // Queens rules apply when the match is in Queens OR Queens is what was chosen,
  // so "15-30 Main St, Queens" is never read as "15 to 30" on a Brooklyn guess.
  const matches = list.filter(f => houseNumbersMatch(typed, f.properties.housenumber, { queens: borough === 'Queens' || sameBorough(f, 'Queens') }))
  const feature = (borough ? matches.find(f => sameBorough(f, borough)) : matches[0]) || null
  const elsewhere = !feature && matches.length ? matches[0] : null
  return { feature, near: feature || elsewhere ? null : (list[0] || null), elsewhere, typed }
}
