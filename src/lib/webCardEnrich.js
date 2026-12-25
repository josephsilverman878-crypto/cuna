import { cardStreetAddress, confidentMatch } from './webCardAddress.js'

// Cuna's own and public information for the address on a card for a home
// found on another site: a point for the map, the neighborhood it falls in,
// the nearest subway lines and the building's city records.
//
// It READS only, in the browser, through loaders the app already has, which
// the caller hands in as `deps` (src/components/chat/WebCardExtras.jsx):
//   geocodeAddress, neighborhoodForPoint   src/lib/geocode.js (NYC GeoSearch)
//   nearbyStations                         src/lib/subway.js
//   pickRoutes                             src/lib/listingChips.js
//   buildingFacts                          src/lib/building.js (NYC PLUTO)
// Nothing here goes to another listing site, and nothing here is kept: the
// answer lives in the Map below until the tab closes. It is never put in the
// database, the saved chat, the browser's storage or a request to Cuna's
// server. A saved chat works it out again when it is opened.
//
// No confident match (confidentMatch in webCardAddress.js) means null: the
// card shows what its source states and nothing more. A lookup that FAILED
// (no network, the database did not answer) is not a "no match": it throws,
// is not remembered, and the card asks again the next time it comes near.

const SUBWAY_MAX_M = 800      // about a 10 minute walk, as on listing cards
const SUBWAY_STATIONS = 2
const MAX_REMEMBERED = 200
const remembered = new Map()  // address key -> Promise<extras | null>

const BBL = /^[1-5][0-9]{9}$/

// The city-records line of a card: "Built 1931 · 12 floors · 48 homes ·
// Elevator apartment building". Only what buildingFacts() returned.
export function buildingFactsLine(b) {
  if (!b || typeof b !== 'object') return ''
  const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0)
  return [
    n(b.year_built) ? `Built ${n(b.year_built)}` : '',
    n(b.floors) ? `${n(b.floors)} ${n(b.floors) === 1 ? 'floor' : 'floors'}` : '',
    n(b.units_res) ? `${n(b.units_res)} ${n(b.units_res) === 1 ? 'home' : 'homes'}` : '',
    typeof b.class_label === 'string' ? b.class_label.trim() : '',
  ].filter(Boolean).join(' · ')
}

// The map on a card: ONE still picture from Mapbox's Static Images API, with
// a pin on the matched point. Not a live map: a row of cards would otherwise
// hold a map engine each. '' with no token or no point (the card then keeps
// its quiet placeholder). The token is Mapbox's public one, the same the
// live maps use (src/lib/mapbox.js).
export function staticMapUrl({ lat, lng, token, color = '' } = {}) {
  const y = Number(lat), x = Number(lng)
  if (typeof token !== 'string' || !/^pk\.[\w.-]+$/.test(token)) return ''
  if (lat == null || lng == null || !Number.isFinite(y) || !Number.isFinite(x) || y === 0 || x === 0) return ''
  const at = `${x.toFixed(5)},${y.toFixed(5)}`
  const pin = /^#?[0-9a-f]{6}$/i.test(color) ? `pin-s+${color.replace('#', '')}` : 'pin-s'
  return `https://api.mapbox.com/styles/v1/mapbox/light-v11/static/${pin}(${at})/${at},15,0/480x270@2x?access_token=${token}`
}

async function load(parts, deps) {
  // The lookup throws when it finds no such building; that is "no match".
  // A lookup that did not answer is thrown on, so it can be tried again.
  let match = null
  try {
    match = await deps.geocodeAddress({ address: parts.line, city: parts.borough, zip_code: parts.zip })
  } catch (err) {
    if (err?.kind === 'network') throw err
    return null
  }
  let hood = null
  try { hood = await deps.neighborhoodForPoint(match.lng, match.lat) } catch (err) {
    // Without a borough or a ZIP code the neighborhood is what decides the
    // match. A read that failed is not a "no": ask again later.
    if (!parts.borough && !parts.zip) throw err
    hood = null
  }
  if (!confidentMatch(parts, match, hood).ok) return null
  const bbl = BBL.test(String(match.bbl || '')) ? String(match.bbl) : ''
  const [routes, building] = await Promise.all([
    Promise.resolve().then(() => deps.nearbyStations(match.lng, match.lat, { limit: SUBWAY_STATIONS, maxM: SUBWAY_MAX_M }))
      .then(stations => deps.pickRoutes(stations)).catch(() => []),
    bbl ? Promise.resolve().then(() => deps.buildingFacts(bbl)).catch(() => null) : null,
  ])
  return {
    lat: Number(match.lat), lng: Number(match.lng),
    neighborhood: typeof hood?.name === 'string' ? hood.name : '',
    routes: Array.isArray(routes) ? routes : [],
    building: building ? { bbl, line: buildingFactsLine(building) } : null,
  }
}

// Extras for one card, asked once per address in a session.
//   -> null (no full street address, or no confident match) or
//      { lat, lng, neighborhood, routes: ['N', 'W'], building: { bbl, line } | null }
export function webCardExtras(card, deps) {
  const parts = cardStreetAddress(card)
  if (!parts) return Promise.resolve(null)
  if (remembered.has(parts.key)) return remembered.get(parts.key)
  if (remembered.size >= MAX_REMEMBERED) remembered.delete(remembered.keys().next().value)
  const asked = load(parts, deps).catch(err => {
    // Not remembered, so coming back to the card asks again.
    remembered.delete(parts.key)
    throw err
  })
  remembered.set(parts.key, asked)
  return asked
}

// For tests: forget every answer.
export function forgetWebCardExtras() {
  remembered.clear()
}
