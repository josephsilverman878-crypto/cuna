// "Search this on StreetEasy": the link behind the button. Pure: no imports,
// no network. Cuna fetches nothing from StreetEasy; this only writes the
// address of a StreetEasy search, which opens in the person's own browser.
//
// The format of a StreetEasy search address (their public search pages):
//   https://streeteasy.com/for-rent/<area>/<filter>|<filter>
//   https://streeteasy.com/for-sale/<area>/<filter>|<filter>
// <area> is "nyc", a borough, or one of their neighborhood names in small
// letters with hyphens. The filters used here:
//   price:2000-4000   price:-4000 (up to)   price:2000- (from)
//   beds>=2 (two or more)   beds<1 (a studio)
// "|", "<" and ">" are written percent-encoded (%7C, %3C, %3E).
//
// An area is only ever one from the table below. A neighborhood that is not
// in it falls back to its borough when the borough is known, and to "nyc"
// when it is not. A name is never turned into a guessed address.

export const STREETEASY_HOME = 'https://streeteasy.com'

const BOROUGHS = {
  manhattan: 'manhattan',
  brooklyn: 'brooklyn',
  queens: 'queens',
  bronx: 'bronx',
  'the bronx': 'bronx',
  'staten island': 'staten-island',
}

// name (small letters) -> [StreetEasy area or null, borough]. null means
// "the borough is known, the StreetEasy name is not": the borough is used.
const AREAS = {
  // Brooklyn
  'park slope': ['park-slope', 'brooklyn'],
  'carroll gardens': ['carroll-gardens', 'brooklyn'],
  'cobble hill': ['cobble-hill', 'brooklyn'],
  'brooklyn heights': ['brooklyn-heights', 'brooklyn'],
  williamsburg: ['williamsburg', 'brooklyn'],
  greenpoint: ['greenpoint', 'brooklyn'],
  bushwick: ['bushwick', 'brooklyn'],
  'bedford-stuyvesant': ['bedford-stuyvesant', 'brooklyn'],
  'bedford stuyvesant': ['bedford-stuyvesant', 'brooklyn'],
  'bed-stuy': ['bedford-stuyvesant', 'brooklyn'],
  'bed stuy': ['bedford-stuyvesant', 'brooklyn'],
  'crown heights': ['crown-heights', 'brooklyn'],
  'prospect heights': ['prospect-heights', 'brooklyn'],
  'fort greene': ['fort-greene', 'brooklyn'],
  'clinton hill': ['clinton-hill', 'brooklyn'],
  'bay ridge': ['bay-ridge', 'brooklyn'],
  'sunset park': ['sunset-park', 'brooklyn'],
  dumbo: ['dumbo', 'brooklyn'],
  gowanus: ['gowanus', 'brooklyn'],
  'downtown brooklyn': ['downtown-brooklyn', 'brooklyn'],
  flatbush: ['flatbush', 'brooklyn'],
  'ditmas park': ['ditmas-park', 'brooklyn'],
  // Cuna's one entry for two StreetEasy areas: the borough.
  'flatbush / ditmas park': [null, 'brooklyn'],
  // Manhattan
  'east village': ['east-village', 'manhattan'],
  'west village': ['west-village', 'manhattan'],
  'lower east side': ['lower-east-side', 'manhattan'],
  les: ['lower-east-side', 'manhattan'],
  'upper west side': ['upper-west-side', 'manhattan'],
  uws: ['upper-west-side', 'manhattan'],
  'upper east side': ['upper-east-side', 'manhattan'],
  ues: ['upper-east-side', 'manhattan'],
  chelsea: ['chelsea', 'manhattan'],
  'murray hill': ['murray-hill', 'manhattan'],
  'financial district': ['financial-district', 'manhattan'],
  fidi: ['financial-district', 'manhattan'],
  soho: ['soho', 'manhattan'],
  tribeca: ['tribeca', 'manhattan'],
  'greenwich village': ['greenwich-village', 'manhattan'],
  'washington heights': ['washington-heights', 'manhattan'],
  inwood: ['inwood', 'manhattan'],
  'east harlem': ['east-harlem', 'manhattan'],
  // StreetEasy splits Harlem into several areas, and "downtown", "midtown"
  // and "uptown" are not one area there: the borough.
  harlem: [null, 'manhattan'],
  downtown: [null, 'manhattan'],
  'downtown manhattan': [null, 'manhattan'],
  'lower manhattan': [null, 'manhattan'],
  midtown: [null, 'manhattan'],
  uptown: [null, 'manhattan'],
  // Queens
  astoria: ['astoria', 'queens'],
  'long island city': ['long-island-city', 'queens'],
  lic: ['long-island-city', 'queens'],
  'forest hills': ['forest-hills', 'queens'],
  sunnyside: ['sunnyside', 'queens'],
  'jackson heights': ['jackson-heights', 'queens'],
  ridgewood: ['ridgewood', 'queens'],
}

const CITY = new Set(['nyc', 'new york', 'new york city', 'ny', 'the city'])

const BOROUGH_NAMES = { manhattan: 'Manhattan', brooklyn: 'Brooklyn', queens: 'Queens', bronx: 'the Bronx', 'staten-island': 'Staten Island' }

const own = (table, k) => Object.prototype.hasOwnProperty.call(table, k)

function key(name) {
  return String(name ?? '').toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim()
}

// One typed or stored area name -> { slug, borough, exact } or null.
//   exact  the StreetEasy area is this very place (not its borough)
export function streetEasyArea(name) {
  const k = key(name)
  if (!k) return null
  if (CITY.has(k)) return { slug: 'nyc', borough: null, exact: true }
  if (own(BOROUGHS, k)) return { slug: BOROUGHS[k], borough: BOROUGHS[k], exact: true }
  const hit = own(AREAS, k) ? AREAS[k] : null
  if (!hit) return null
  return hit[0] ? { slug: hit[0], borough: hit[1], exact: true } : { slug: hit[1], borough: hit[1], exact: false }
}

// Several areas become ONE StreetEasy area (their search address takes one
// name): the place itself when there is one, the borough when every place
// is in the same borough, and the whole city otherwise. A name that is not
// in the table is left out; with nothing left, the whole city.
function pickArea(names) {
  const found = []
  let unknown = 0
  for (const n of names) {
    if (!key(n)) continue
    const a = streetEasyArea(n)
    if (a) found.push(a); else unknown += 1
  }
  let places = found.filter(a => a.slug !== 'nyc')
  // "Park Slope, Brooklyn": the borough only says where Park Slope is. A
  // borough named beside one of its own neighborhoods does not widen the link.
  const exact = places.filter(a => a.exact && a.slug !== a.borough)
  if (exact.length) places = places.filter(a => !(a.exact && a.slug === a.borough && exact.some(e => e.borough === a.slug)))
  if (places.length === 0) return { slug: 'nyc', narrowed: false, widened: unknown > 0 }
  const slugs = [...new Set(places.map(a => a.slug))]
  if (slugs.length === 1) return { slug: slugs[0], narrowed: true, widened: unknown > 0 || !places.every(a => a.exact) }
  const boroughs = [...new Set(places.map(a => a.borough))]
  if (boroughs.length === 1 && boroughs[0]) return { slug: boroughs[0], narrowed: true, widened: true }
  return { slug: 'nyc', narrowed: false, widened: true }
}

function amount(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n > 0 && n < 1_000_000_000 ? n : null
}

function bedsOf(c) {
  const raw = c.beds ?? c.beds_min ?? c.bedsMin
  if (raw === null || raw === undefined || raw === '') return null
  if (typeof raw === 'string' && /^studio$/i.test(raw.trim())) return 0
  // A number, or a string of digits. Anything else (true, [], ' ') is not a
  // bedroom count, whatever Number() would make of it.
  if (typeof raw !== 'number' && !(typeof raw === 'string' && /^\d{1,2}$/.test(raw.trim()))) return null
  const n = Number(raw)
  return Number.isInteger(n) && n >= 0 && n <= 10 ? n : null
}

function areaNames(c) {
  const list = []
  for (const v of [c.areas, c.neighborhoods, c.other_areas, c.otherAreas, c.area, c.neighborhood, c.borough]) {
    if (Array.isArray(v)) list.push(...v)
    else if (typeof v === 'string') list.push(v)
  }
  return list.filter(x => typeof x === 'string')
}

const dollars = (n) => '$' + n.toLocaleString('en-US')

const SPELLED = { dumbo: 'DUMBO', soho: 'SoHo', 'bedford-stuyvesant': 'Bedford-Stuyvesant' }
function areaLabel(slug) {
  if (slug === 'nyc') return 'New York City'
  if (own(BOROUGH_NAMES, slug)) return BOROUGH_NAMES[slug]
  return (own(SPELLED, slug) && SPELLED[slug]) || slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
}

// The whole answer: the address, plus plain words for what the link holds,
// so the button can say what the person will get before they press it.
//
//   criteria  { kind: 'rent' | 'sale' (default rent),
//               beds | beds_min: 0 for a studio, 2 for two or more,
//               priceMin | price_min, priceMax | price_max,
//               areas | neighborhoods | other_areas | area | neighborhood | borough }
//   -> { url, area, summary, widened }
//      widened  true when a place asked for is not in the link as itself
//               (its borough or the whole city is used instead)
export function streetEasySearch(criteria) {
  const c = criteria && typeof criteria === 'object' ? criteria : {}
  const sale = c.kind === 'sale' || c.kind === 'buy'
  let min = amount(c.priceMin ?? c.price_min)
  let max = amount(c.priceMax ?? c.price_max)
  if (min !== null && max !== null && min > max) [min, max] = [max, min]
  const beds = bedsOf(c)
  const picked = pickArea(areaNames(c))

  const filters = []
  if (min !== null || max !== null) filters.push(`price:${min ?? ''}-${max ?? ''}`)
  if (beds === 0) filters.push('beds%3C1')
  else if (beds !== null) filters.push(`beds%3E=${beds}`)
  const url = `${STREETEASY_HOME}/${sale ? 'for-sale' : 'for-rent'}/${picked.slug}` + (filters.length ? '/' + filters.join('%7C') : '')

  const area = areaLabel(picked.slug)
  const parts = [`${sale ? 'Homes for sale' : 'Rentals'} in ${area}`]
  if (beds === 0) parts.push('studios')
  else if (beds !== null) parts.push(beds === 1 ? '1 or more bedrooms' : `${beds} or more bedrooms`)
  if (min !== null && max !== null) parts.push(`${dollars(min)} to ${dollars(max)}`)
  else if (max !== null) parts.push(`up to ${dollars(max)}`)
  else if (min !== null) parts.push(`from ${dollars(min)}`)
  return { url, area, summary: parts.join(', '), widened: picked.widened }
}

export function streetEasyUrl(criteria) {
  return streetEasySearch(criteria).url
}
