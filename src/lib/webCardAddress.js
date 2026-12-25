import { parseHouseNumber, typedHouseNumber } from './houseNumber.js'

// The street address on a card for a home found on another site, and whether
// a match from the city's address lookup (NYC GeoSearch, through
// src/lib/geocode.js) is confidently THAT building. Pure: no network, no
// React, loads in plain Node (tests/web-card-extras.test.mjs).
//
// Why this is strict: the public facts Cuna adds to such a card (a map, the
// subway lines, the neighborhood, the building's city records) are only true
// when the point is the right building. A wrong match would put another
// building's facts on a home, so anything short of confident is no match and
// the card shows none of it. Never guess.

// One spelling per street word, so "W 42nd St" and "West 42 Street" compare
// equal. Only spellings: nothing here moves a street.
const WORDS = {
  west: 'w', east: 'e', north: 'n', south: 's',
  street: 'st', str: 'st', saint: 'st',
  avenue: 'ave', av: 'ave', aven: 'ave',
  boulevard: 'blvd', boul: 'blvd',
  road: 'rd', place: 'pl', drive: 'dr', court: 'ct', lane: 'ln',
  terrace: 'ter', terr: 'ter', parkway: 'pkwy', pky: 'pkwy', square: 'sq',
  plaza: 'plz', highway: 'hwy', turnpike: 'tpke', expressway: 'expy',
  crescent: 'cres', heights: 'hts', fort: 'ft', mount: 'mt',
  first: '1', second: '2', third: '3', fourth: '4', fifth: '5', sixth: '6',
  seventh: '7', eighth: '8', ninth: '9', tenth: '10', eleventh: '11', twelfth: '12',
}
const STREET_TYPES = new Set(['st', 'ave', 'blvd', 'rd', 'pl', 'dr', 'ct', 'ln', 'ter', 'pkwy', 'sq', 'plz', 'hwy', 'tpke', 'expy', 'cres', 'way', 'row', 'walk', 'loop', 'broadway', 'bowery', 'concourse', 'slip', 'alley', 'oval', 'mews'])

// "West 42nd Street" -> "w 42 st". Letters and digits only, one spelling per
// word, "42nd" as "42", "Avenue of the Americas" as "6 ave".
export function streetKey(street) {
  const words = String(street ?? '').toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
    .map(w => WORDS[w] || w)
    .map(w => (/^\d+(?:st|nd|rd|th)$/.test(w) ? w.replace(/\D+$/, '') : w))
  const key = words.join(' ')
  return key === 'ave of the americas' ? '6 ave' : key
}

const BOROUGH_NAMES = { manhattan: 'Manhattan', brooklyn: 'Brooklyn', queens: 'Queens', bronx: 'Bronx', 'the bronx': 'Bronx', 'staten island': 'Staten Island' }
// The one borough a text names, or '' when it names none or two. A borough
// counts only as a WHOLE comma-separated part: "Brooklyn", "Park Slope,
// Brooklyn", "The Bronx". "Manhattan Beach" and "Brooklyn Manor" are
// neighborhoods (in Brooklyn and in Queens), "Bronx Park" is a park, and
// "Brooklyn or Queens" is no answer.
export function boroughIn(text) {
  const found = new Set()
  for (const part of String(text ?? '').split(',')) {
    const name = BOROUGH_NAMES[part.toLowerCase().replace(/[^a-z]+/g, ' ').trim()]
    if (name) found.add(name)
  }
  return found.size === 1 ? [...found][0] : ''
}

const plain = (v) => String(v ?? '').toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
const sameNumber = (a, b) => {
  const x = parseHouseNumber(a), y = parseHouseNumber(b)
  if (!x || !y) return false
  const joined = (p) => String(parseInt(p.first, 10)) + (p.second === null ? '' : p.second)
  return joined(x) === joined(y) && x.suffix === y.suffix
}

// A unit at the end of a street line is not part of the street:
// "#12A", "Apt 4E", "Unit 4E", "PH", "Floor 3", and a bare "10M".
const UNIT_MARK = /\s*(?:#\s*[a-z0-9-]+|\b(?:apt|apartment|unit|suite|ste|ph|penthouse|floor|fl|rm|room)\b\.?\s*#?\s*[a-z0-9-]*)\s*$/i
const ORDINAL = /^\d+(?:st|nd|rd|th)$/i
const BARE_UNIT = /^(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{2,6}$/i

// The parts of a card's street address, or null when the card has no full
// one. A full street address is a house number followed by a street name
// ("233 Broadway #12A", "350 W 42nd St"); a card with only an area
// ("Financial District") has none, and gets no map and no city facts.
//   -> { line, number, street, borough, zip, area, key }
//   line     what is looked up: the number and the street, without the unit
//   street   the street as streetKey() spells it
//   borough  the one borough the card's area or the address itself names
//   zip      a ZIP code written after the street
//   key      what a session's answers are remembered under
// The word-only parts of a link's path, as a comma-separated list
// ("nyc, park slope"). Parts with a digit (an address, an id) are left out.
export function urlPlaceWords(url) {
  try {
    const path = new URL(String(url)).pathname
    return path.split('/').map(p => decodeURIComponent(p).replace(/[-_+]+/g, ' ').trim().toLowerCase())
      .filter(p => p.length >= 3 && p.length <= 40 && !/\d/.test(p)).slice(0, 6).join(', ')
  } catch { return '' }
}

export function cardStreetAddress(card) {
  const address = typeof card?.address === 'string' ? card.address.replace(/\s+/g, ' ').trim() : ''
  if (!address || address.length > 120) return null
  const comma = address.indexOf(',')
  let head = comma < 0 ? address : address.slice(0, comma)
  const tail = comma < 0 ? '' : address.slice(comma + 1)
  const number = typedHouseNumber(head)
  // The address must open with the number: "One Penn Plaza" and "Apt 4 at
  // 233 Broadway" are not read.
  if (!number || !/^\s*\d/.test(head)) return null
  // Take units off the end until none is left ("233 Broadway Apt 12 #A").
  for (let i = 0; i < 3 && UNIT_MARK.test(head); i++) head = head.replace(UNIT_MARK, '')
  let rest = head.trim().slice(head.trim().search(/\d/))
  const numberEnd = /^\d+(?:\s*-\s*\d+)?(?:[a-z](?=\s|$)|\s+1\/2)?/i.exec(rest)
  rest = rest.slice(numberEnd ? numberEnd[0].length : number.length).trim()
  const words = rest.split(' ').filter(Boolean)
  // "225 Rector Place 10M": a last word with a letter and a digit that is
  // not "42nd" is a unit.
  if (words.length > 1 && BARE_UNIT.test(words[words.length - 1]) && !ORDINAL.test(words[words.length - 1])) words.pop()
  const streetText = words.join(' ')
  const street = streetKey(streetText)
  // A street name needs a word of its own: letters, or a numbered street
  // with its kind ("9 st"). A bare second number is not a street.
  const parts = street.split(' ').filter(Boolean)
  if (parts.length === 0 || !/[a-z]/.test(street)) return null
  if (parts.length === 1 && parts[0].length < 3 && !STREET_TYPES.has(parts[0])) return null
  const area = typeof card?.area === 'string' ? card.area.replace(/\s+/g, ' ').trim() : ''
  // The link's own path often names the place (".../nyc/park-slope/209-seventh-avenue/...").
  // Its word-only parts are a second place to look for the neighborhood's
  // name; they never set the borough.
  const urlArea = urlPlaceWords(card?.url)
  // The address may name a borough itself ("..., Brooklyn, NY 11201"). When
  // it and the area name two different ones, neither is trusted.
  const fromTail = boroughIn(tail), fromArea = boroughIn(area)
  const clash = !!fromTail && !!fromArea && fromTail !== fromArea
  const borough = clash ? '' : (fromTail || fromArea)
  const zip = /\b(1[01]\d{3})\b/.exec(tail)?.[1] || ''
  if (clash) return null
  return {
    line: `${number} ${streetText}`.trim(), number, street, borough, zip, area, urlArea,
    key: [number.toLowerCase(), street, borough.toLowerCase(), zip, plain(area)].join('|'),
  }
}

// Does the card's area name the neighborhood the point falls in? The same
// name (any comma-separated part of the area), or the same name but for ONE
// leading direction word on one side: "Williamsburg" and "East
// Williamsburg", "Harlem" and "East Harlem". Never by a shared word:
// "Village" is not "Queens Village", and "East Village" is not "West
// Village". An area that is only a generic word names no place.
const LEADING = new Set(['east', 'west', 'north', 'south', 'upper', 'lower'])
const GENERIC = new Set(['village', 'heights', 'park', 'hill', 'hills', 'east', 'west', 'north', 'south', 'upper', 'lower', 'side', 'slope', 'gardens', 'beach', 'town', 'city', 'new york', 'nyc', 'ny', 'downtown', 'midtown', 'uptown', 'the village', 'square', 'point', 'terrace', 'manor', 'harbor', 'island', 'bay', 'ridge', 'east side', 'west side'])
const withoutLead = (name) => { const w = name.split(' '); return w.length > 1 && LEADING.has(w[0]) ? w.slice(1).join(' ') : '' }
export function areaNamesPlace(area, hood) {
  const n = plain(hood?.name)
  if (n.length < 3) return false
  return String(area ?? '').split(',').map(plain).some(a => {
    if (a.length < 3 || GENERIC.has(a)) return false
    if (a === n) return true
    return (withoutLead(n) === a) !== (withoutLead(a) === n) && !GENERIC.has(withoutLead(n) || withoutLead(a))
  })
}

// Is `match` (what geocodeAddress() resolved: { label, borough, zip, lat,
// lng, ... }) confidently the building on the card? ALL of these:
//   - the match has a point and a street line
//   - its house number is the card's, exactly ("30-15" and "3015" are one
//     number; "12A" is not "12" and 123 is not the span "123-125")
//   - its street is the card's after streetKey()
//   - when the card names a borough, the match is in it; when the card
//     gives a ZIP code, the match has the same one
//   - something on the card says WHERE in the city it is: a borough, a ZIP
//     code, or an area that names the neighborhood the point falls in
//     (`hood`, from neighborhoodForPoint; areaNamesPlace above). "123 Main
//     St" alone exists in several boroughs, and the lookup would pick one.
//   -> { ok: true } or { ok: false, reason }
export function confidentMatch(parts, match, hood = null) {
  if (!parts) return { ok: false, reason: 'no_address' }
  const lat = Number(match?.lat), lng = Number(match?.lng)
  if (!match || match.lat == null || match.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0) return { ok: false, reason: 'no_point' }
  const line = String(match.label ?? '').split(',')[0].trim()
  const found = /^(\d+(?:\s*-\s*\d+)?[a-z]?(?:\s+1\/2)?)\s+(.+)$/i.exec(line)
  if (!found) return { ok: false, reason: 'no_number' }
  if (!sameNumber(parts.number, found[1])) return { ok: false, reason: 'number' }
  if (streetKey(found[2]) !== parts.street) return { ok: false, reason: 'street' }
  const where = boroughIn(match.borough)
  if (parts.borough && where !== parts.borough) return { ok: false, reason: 'borough' }
  if (parts.zip && String(match.zip ?? '').trim().slice(0, 5) !== parts.zip) return { ok: false, reason: 'zip' }
  if (!parts.borough && !parts.zip && !areaNamesPlace(parts.area, hood) && !areaNamesPlace(parts.urlArea, hood)) return { ok: false, reason: 'place' }
  return { ok: true }
}
