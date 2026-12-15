import { useEffect, useRef, useState } from 'react'
import { getNextOpenHouses } from './openHouses'
import { nearbyStations } from './subway'
import { isVerifiedListing } from './verified'
import { pickRoutes } from './listingChips.js'

// The extra facts a listing card can show that are not on the listing row:
// the next open house, the nearest subway lines, and whether the database
// says the listing is verified. ListingCard never fetches; the page that
// shows a list of cards calls this ONCE for the page of rows and hands each
// card its `extras`.
//
// Nothing here is new: every loader reuses a query the app already makes.
//   open houses   getNextOpenHouses(ids)         one query for the whole page
//   verified      isVerifiedListing(id)          batched by src/lib/verified.js
//   subway lines  nearby_subway_stations(point)  one small call per listing,
//                                                remembered for the session
// Anything that fails or is missing is simply left out. A card without
// extras is still a complete card.
//
// Price drops are not loaded here: nothing a browser can read carries a
// listing's price history for a list of ids. A row that already has
// last_price_change (the listing page's get_listing_public()) is passed on.

const SUBWAY_MAX_M = 800      // about a 10 minute walk
const SUBWAY_STATIONS = 2
const SUBWAY_AT_ONCE = 4
const routesCache = new Map() // listing id -> ['N', 'W'] (also [] for "none nearby")

function hasPoint(l) {
  return l?.id && Number.isFinite(Number(l.lat)) && Number.isFinite(Number(l.lng)) && l.lat !== null && l.lng !== null
}

// { [listingId]: ['N', 'W'] } for the listings that have a point on the map.
export async function loadSubwayRoutes(listings) {
  const out = {}
  const todo = []
  for (const l of listings || []) {
    if (!hasPoint(l)) continue
    if (routesCache.has(l.id)) out[l.id] = routesCache.get(l.id)
    else if (!todo.some(x => x.id === l.id)) todo.push(l)
  }
  let next = 0
  async function worker() {
    while (next < todo.length) {
      const l = todo[next++]
      try {
        const stations = await nearbyStations(Number(l.lng), Number(l.lat), { limit: SUBWAY_STATIONS, maxM: SUBWAY_MAX_M })
        const routes = pickRoutes(stations)
        routesCache.set(l.id, routes)
        out[l.id] = routes
      } catch (err) {
        // Not remembered, so a later page can try again. The card shows no lines.
        console.error('Subway lines unavailable:', err?.message || err)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(SUBWAY_AT_ONCE, todo.length) }, worker))
  return out
}

// { [listingId]: { starts_at, ends_at } }
export async function loadOpenHouses(ids) {
  try { return await getNextOpenHouses(ids) } catch (err) { console.error('Open houses unavailable:', err); return {} }
}

// { [listingId]: true | false }, from listings_verified() through the
// shared batcher. A failed check answers false: the badge is never a guess.
export async function loadVerified(ids) {
  const out = {}
  await Promise.all((ids || []).map(async id => {
    try { out[id] = await isVerifiedListing(id) } catch { out[id] = false }
  }))
  return out
}

// Everything for one page of listings:
//   { [id]: { nextOpenHouse, subwayRoutes, verified, priceChange } }
// Switch a part off with { openHouses: false }, { subway: false } or
// { verified: false } (for example subway on a page with a great many rows).
export async function loadListingExtras(listings, { openHouses = true, subway = true, verified = true } = {}) {
  const rows = (listings || []).filter(l => l?.id)
  const ids = [...new Set(rows.map(l => l.id))]
  if (ids.length === 0) return {}
  const [houses, routes, checks] = await Promise.all([
    openHouses ? loadOpenHouses(ids) : {},
    subway ? loadSubwayRoutes(rows).catch(() => ({})) : {},
    verified ? loadVerified(ids) : {},
  ])
  const out = {}
  for (const l of rows) {
    out[l.id] = {
      nextOpenHouse: houses[l.id] || l.next_open_house || null,
      subwayRoutes: routes[l.id] || [],
      verified: checks[l.id] === true,
      priceChange: l.last_price_change || null,
    }
  }
  return out
}

// The same, as a hook. Give it the rows on screen (it is fine for the list
// to grow as pages load: only ids it has not seen are asked about) and read
// extras[listing.id] for each card.
//   const extras = useListingExtras(listings)
//   <ListingCard listing={l} extras={extras[l.id]} ... />
export function useListingExtras(listings, options) {
  const [extras, setExtras] = useState({})
  const asked = useRef(new Set())
  const opts = useRef(options)
  opts.current = options
  const key = (listings || []).map(l => l?.id).filter(Boolean).join(',')

  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  useEffect(() => {
    const fresh = (listings || []).filter(l => l?.id && !asked.current.has(l.id))
    if (fresh.length === 0) return
    fresh.forEach(l => asked.current.add(l.id))
    // An answer that arrives after the list has grown is still kept: the
    // ids were asked once and will not be asked again.
    loadListingExtras(fresh, opts.current)
      .then(found => { if (alive.current) setExtras(prev => ({ ...prev, ...found })) })
      .catch(err => {
        console.error('Listing extras unavailable:', err)
        // Let a later render ask again.
        fresh.forEach(l => asked.current.delete(l.id))
      })
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  return extras
}
