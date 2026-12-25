// The pure half of the feed search: the sort list, the filter vocabulary,
// and the helpers that normalise, count, describe and "chip" a filter set.
// No network and no imports that need a browser, so it runs in plain Node
// (tests/listings-card.test.mjs). src/lib/search.js re-exports everything
// here, so pages keep importing from '../lib/search'.

export const SORTS = [
  { id: 'newest',     label: 'Newest',                     col: 'created_at',          asc: false },
  { id: 'price_asc',  label: 'Price: low to high',         col: 'price',               asc: true },
  { id: 'price_desc', label: 'Price: high to low',         col: 'price',               asc: false },
  { id: 'net_asc',    label: 'Net effective: low to high', col: 'net_effective_price', asc: true },
  { id: 'sqft_desc',  label: 'Largest',                    col: 'sqft',                asc: false },
  { id: 'updated',    label: 'Recently updated',           col: 'updated_at',          asc: false },
]
export const PRICE_BASIS_OPTIONS = [
  { value: 'gross', label: 'Gross rent' },
  { value: 'net', label: 'Net effective rent' },
]
export const DEFAULT_SORT = 'newest'

// The line beside the map's buttons. `shown` is the pins on the map now,
// `limit` the most the map asks for, `read` how many rows the pin read
// itself gave back (before homes hidden in this visit were taken off the
// map). Only a read that came back full means the map is not everything;
// homes hidden under an earlier search say nothing about this one.
export function mapPinNote(shown, limit, read = shown) {
  if (shown === 0) return 'No Cunas on the map yet'
  if (Math.max(shown, Number(read) || 0) >= limit) return `Showing ${shown.toLocaleString('en-US')} Cunas on the map. Narrow your search to see them all.`
  return shown === 1 ? '1 Cuna on the map' : `${shown} Cunas on the map`
}

// Stored labels, exactly as PostListing/EditListing write them into
// listings.amenities, so the array containment filter matches.
export const AMENITY_OPTIONS = [
  'Doorman', 'Elevator', 'Gym', 'Laundry', 'Dishwasher', 'Hardwood floors',
  'Roof deck', 'Central air', 'Washer/dryer', 'Parking', 'Storage',
]
export const PETS_OPTIONS = [
  { value: 'allowed', label: 'Pets allowed' },
  { value: 'cats_only', label: 'Cats only' },
  { value: 'none', label: 'No pets' },
]
export const BEDS_OPTIONS = [
  { value: '', label: 'Any' }, { value: '0', label: 'Studio+' }, { value: '1', label: '1+' },
  { value: '2', label: '2+' }, { value: '3', label: '3+' }, { value: '4', label: '4+' },
]
export const BATHS_OPTIONS = [
  { value: '', label: 'Any' }, { value: '1', label: '1+' }, { value: '1.5', label: '1.5+' },
  { value: '2', label: '2+' }, { value: '3', label: '3+' },
]

export const EMPTY_FILTERS = Object.freeze({
  price_min: '', price_max: '', beds_min: '', baths_min: '', sqft_min: '',
  amenities: [], pets: [], price_basis: 'gross', listing_type: 'rent',
})

export function normalizeFilters(f) {
  const n = { ...EMPTY_FILTERS, ...(f || {}) }
  n.amenities = Array.isArray(n.amenities) ? n.amenities.filter(a => AMENITY_OPTIONS.includes(a)) : []
  n.pets = Array.isArray(n.pets) ? n.pets.filter(p => PETS_OPTIONS.some(o => o.value === p)) : []
  n.price_basis = n.price_basis === 'net' ? 'net' : 'gross'
  n.listing_type = n.listing_type === 'sale' ? 'sale' : 'rent'
  for (const k of ['price_min', 'price_max', 'beds_min', 'baths_min', 'sqft_min']) {
    n[k] = n[k] === null || n[k] === undefined ? '' : String(n[k])
  }
  return n
}

function num(v) {
  if (v === '' || v === null || v === undefined) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export function countActiveFilters(filters, neighborhoodIds = [], area = null) {
  const f = normalizeFilters(filters)
  let n = 0
  if (num(f.price_min) !== null) n++
  if (num(f.price_max) !== null) n++
  if (num(f.beds_min) !== null) n++
  if (num(f.baths_min) !== null) n++
  if (num(f.sqft_min) !== null) n++
  if (f.amenities.length) n++
  if (f.pets.length) n++
  if ((neighborhoodIds || []).length) n++
  if (area) n++
  return n
}

// Filters as the RPC and the saved_searches.filters column store them.
export function filtersForServer(filters) {
  const f = normalizeFilters(filters)
  const out = {}
  const pmin = num(f.price_min), pmax = num(f.price_max)
  const bmin = num(f.beds_min), bath = num(f.baths_min), sq = num(f.sqft_min)
  if (pmin !== null) out.price_min = Math.max(0, Math.round(pmin))
  if (pmax !== null) out.price_max = Math.max(0, Math.round(pmax))
  if (bmin !== null) out.beds_min = bmin
  if (bath !== null) out.baths_min = bath
  if (sq !== null) out.sqft_min = Math.max(0, Math.round(sq))
  if (f.amenities.length) out.amenities = f.amenities
  if (f.pets.length) out.pets = f.pets
  if (f.price_basis === 'net' && f.listing_type !== 'sale' && (pmin !== null || pmax !== null)) out.price_basis = 'net'
  if (f.listing_type === 'sale') out.listing_type = 'sale'
  return out
}

// Plain-English summary of a filter set, for saved searches and chips.
export function describeFilters(filters, neighborhoodNames = [], hasArea = false) {
  const f = normalizeFilters(filters)
  const parts = []
  if (f.listing_type === 'sale') parts.push('For sale')
  const pmin = num(f.price_min), pmax = num(f.price_max)
  const basis = f.price_basis === 'net' && f.listing_type !== 'sale' && (pmin !== null || pmax !== null) ? ' net' : ''
  if (pmin !== null && pmax !== null) parts.push(`$${pmin.toLocaleString()}–$${pmax.toLocaleString()}${basis}`)
  else if (pmin !== null) parts.push(`$${pmin.toLocaleString()}+${basis}`)
  else if (pmax !== null) parts.push(`up to $${pmax.toLocaleString()}${basis}`)
  if (num(f.beds_min) !== null) parts.push(num(f.beds_min) === 0 ? 'studio+' : `${f.beds_min}+ bed`)
  if (num(f.baths_min) !== null) parts.push(`${f.baths_min}+ bath`)
  if (num(f.sqft_min) !== null) parts.push(`${num(f.sqft_min).toLocaleString()}+ sqft`)
  if (f.pets.length) parts.push(f.pets.map(p => PETS_OPTIONS.find(o => o.value === p)?.label || p).join(' or '))
  if (f.amenities.length) parts.push(f.amenities.join(', '))
  if (neighborhoodNames.length) {
    parts.push(neighborhoodNames.length <= 3 ? neighborhoodNames.join(', ') : `${neighborhoodNames.slice(0, 2).join(', ')} +${neighborhoodNames.length - 2} more`)
  }
  if (hasArea) parts.push('drawn area')
  if (parts.length === 1 && f.listing_type === 'sale') return 'All Cunas for sale'
  return parts.length ? parts.join(' · ') : 'All Cunas for rent'
}

// The sorts on offer for rentals or for sales (net effective rent means
// nothing for a sale). For the one-tap sort control.
export function sortOptions(listingType = 'rent') {
  return SORTS.filter(s => listingType !== 'sale' || s.id !== 'net_asc')
}

export function sortLabel(sortId) {
  return (SORTS.find(s => s.id === sortId) || SORTS.find(s => s.id === DEFAULT_SORT)).label
}

// The filters that are on, one removable chip each.
//   names: the chosen neighborhoods as [{ id, name }]
//   area:  the drawn map area (GeoJSON) or null
// Returns [{ key, label, patch }]. `patch` is what the feed's applyCriteria()
// takes to switch that one filter off: { filters } carries the WHOLE next
// filter set (applyCriteria replaces filters, it does not merge them),
// { neighborhoodIds } the ids that stay, { area: null } clears the drawing.
// Rent / Buy is not a chip: it has its own control and cannot be "removed".
export function activeFilterChips(filters, names = [], area = null) {
  const f = normalizeFilters(filters)
  const chips = []
  const without = (changes) => ({ filters: { ...f, ...changes } })
  const usd = (n) => '$' + n.toLocaleString('en-US')

  const pmin = num(f.price_min), pmax = num(f.price_max)
  if (pmin !== null || pmax !== null) {
    const net = f.price_basis === 'net' && f.listing_type !== 'sale' ? ' net' : ''
    const label = pmin !== null && pmax !== null ? `${usd(pmin)} to ${usd(pmax)}${net}`
      : pmin !== null ? `${usd(pmin)} or more${net}` : `Up to ${usd(pmax)}${net}`
    chips.push({ key: 'price', label, patch: without({ price_min: '', price_max: '', price_basis: 'gross' }) })
  }
  if (num(f.beds_min) !== null) {
    chips.push({ key: 'beds', label: num(f.beds_min) === 0 ? 'Studio or larger' : `${f.beds_min}+ beds`, patch: without({ beds_min: '' }) })
  }
  if (num(f.baths_min) !== null) chips.push({ key: 'baths', label: `${f.baths_min}+ baths`, patch: without({ baths_min: '' }) })
  if (num(f.sqft_min) !== null) {
    chips.push({ key: 'sqft', label: `${num(f.sqft_min).toLocaleString('en-US')}+ sqft`, patch: without({ sqft_min: '' }) })
  }
  for (const p of f.pets) {
    chips.push({ key: `pets:${p}`, label: PETS_OPTIONS.find(o => o.value === p)?.label || p, patch: without({ pets: f.pets.filter(x => x !== p) }) })
  }
  for (const a of f.amenities) {
    chips.push({ key: `amenity:${a}`, label: a, patch: without({ amenities: f.amenities.filter(x => x !== a) }) })
  }
  const hoods = (names || []).filter(n => n && n.id !== undefined && n.id !== null)
  for (const n of hoods) {
    chips.push({ key: `hood:${n.id}`, label: n.name || 'Neighborhood', patch: { neighborhoodIds: hoods.filter(x => x.id !== n.id).map(x => x.id) } })
  }
  if (area) chips.push({ key: 'area', label: 'Drawn area', patch: { area: null } })
  return chips
}

// The message "Look on other sites too" puts in Ask Cuna, built from the
// search on screen: one plain sentence about the home, never about people.
//   filters: the feed's filters   names: the chosen neighborhoods' names
//   '2+ bedroom rentals in Tribeca, up to $8,000' ->
//   'Search other sites for 2+ bedroom rentals in Tribeca, up to $8,000.'
// A drawn map area cannot be put in words, so it is left out; with no
// neighborhood the place is New York City. The renter taps the button; the
// sentence is never sent by itself.
// The button: "too" at the end of a list of Cuna's homes; without it on an
// empty screen, where there is nothing on Cuna to add to.
export const OTHER_SITES_LABEL = 'Look on other sites too'
export const OTHER_SITES_EMPTY_LABEL = 'Look on other sites'
// Shown when the button is tapped while Cuna is still answering, so the
// tap is never silently lost.
export const OTHER_SITES_BUSY = 'Cuna is still answering. Try again in a moment.'
export function otherSitesAsk(filters, names = []) {
  const f = normalizeFilters(filters)
  const sale = f.listing_type === 'sale'
  const usd = (n) => '$' + Math.round(n).toLocaleString('en-US')
  const beds = num(f.beds_min)
  const kind = sale ? 'homes for sale' : 'rentals'
  const what = beds === null ? kind : beds === 0 ? `studio or larger ${kind}` : `${beds}+ bedroom ${kind}`
  const hoods = (names || []).map(n => String(n || '').trim()).filter(Boolean)
  const list = hoods.length <= 3 ? hoods : [...hoods.slice(0, 3), `${hoods.length - 3} more`]
  const where = list.length === 0 ? 'New York City'
    : list.length === 1 ? list[0]
      : `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}`
  const parts = []
  const pmin = num(f.price_min), pmax = num(f.price_max)
  const net = f.price_basis === 'net' && !sale ? ' net effective' : ''
  if (pmin !== null && pmax !== null) parts.push(`${usd(pmin)} to ${usd(pmax)}${net}`)
  else if (pmax !== null) parts.push(`up to ${usd(pmax)}${net}`)
  else if (pmin !== null) parts.push(`${usd(pmin)} or more${net}`)
  if (num(f.baths_min) !== null) parts.push(`${f.baths_min}+ baths`)
  if (num(f.sqft_min) !== null) parts.push(`${Math.round(num(f.sqft_min)).toLocaleString('en-US')}+ sq ft`)
  for (const p of f.pets) parts.push((PETS_OPTIONS.find(o => o.value === p)?.label || p).toLowerCase())
  if (f.amenities.length) parts.push('with ' + f.amenities.map(a => a.toLowerCase()).join(', '))
  return `Search other sites for ${what} in ${where}${parts.length ? ', ' + parts.join(', ') : ''}.`
}

// What "Clear all" applies: every filter off, Rent / Buy kept.
export function clearFiltersPatch(filters) {
  const f = normalizeFilters(filters)
  return { filters: { ...EMPTY_FILTERS, listing_type: f.listing_type }, neighborhoodIds: [], area: null }
}

// ---------- A search in the address ----------
// The front page's search bar (and older links from the neighborhood pages
// and the chat) open Browse on a search written in the address:
//   /feed?type=<rent|sale>&hood=<neighborhood slug>&price_max=<whole number>&beds_min=<0..4>
// `type` is always written; each of the others only when it is set. The
// same address is where a visitor comes back to after creating an account.
// These four names are the whole contract. Nothing else is read from it.
export const SEARCH_PARAMS = ['type', 'hood', 'price_max', 'beds_min']
const BEDS_IN_ADDRESS = ['0', '1', '2', '3', '4']

// True when any of the four is in the address, with or without a value.
export function hasSearchParams(params) {
  return Boolean(params) && SEARCH_PARAMS.some(k => params.has(k))
}

// Reads the address. `params` is anything with .get() and .has()
// (URLSearchParams); `neighborhoods` is the list from listNeighborhoods().
// Returns null when the address asks for no search (so Browse opens as it
// always has), otherwise { filters, neighborhoodIds } with every other
// filter off. A value that is not understood is left out, never guessed.
export function searchFromParams(params, neighborhoods = []) {
  if (!params) return null
  const raw = (k) => { const v = params.get(k); return typeof v === 'string' ? v : '' }

  const typeRaw = raw('type')
  const type = typeRaw === 'sale' || typeRaw === 'rent' ? typeRaw : null

  // A slug from the front page, or an id from an older link.
  const hoodRaw = raw('hood')
  const hood = hoodRaw ? (neighborhoods || []).find(n => n && (n.slug === hoodRaw || n.id === hoodRaw)) || null : null

  const priceRaw = raw('price_max')
  const price = /^\d{1,9}$/.test(priceRaw) && Number(priceRaw) > 0 ? String(Number(priceRaw)) : ''

  const bedsRaw = raw('beds_min')
  const beds = BEDS_IN_ADDRESS.includes(bedsRaw) ? bedsRaw : ''

  if (!type && !hood && !price && !beds) return null
  return {
    filters: normalizeFilters({ ...EMPTY_FILTERS, listing_type: type || 'rent', price_max: price, beds_min: beds }),
    neighborhoodIds: hood ? [hood.id] : [],
  }
}

// Writes the address for a search: '' when there is no search to write,
// otherwise '?type=..' followed by hood, price_max and beds_min, in that
// order, each only when set. One neighborhood is written by its slug;
// several are left out (the address carries one). Filters the address has
// no name for (baths, size, pets, amenities, a drawn area) are left out.
export function searchToParams(criteria, neighborhoods = []) {
  if (!criteria) return ''
  const f = normalizeFilters(criteria.filters)
  const parts = ['type=' + (f.listing_type === 'sale' ? 'sale' : 'rent')]

  const ids = criteria.neighborhoodIds || []
  if (ids.length === 1) {
    const hood = (neighborhoods || []).find(n => n && n.id === ids[0])
    const name = hood ? (hood.slug || hood.id) : ''
    if (name) parts.push('hood=' + encodeURIComponent(name))
  }

  const price = num(f.price_max)
  if (price !== null && Math.round(price) > 0 && /^\d{1,9}$/.test(String(Math.round(price)))) parts.push('price_max=' + Math.round(price))

  if (BEDS_IN_ADDRESS.includes(f.beds_min)) parts.push('beds_min=' + f.beds_min)

  return '?' + parts.join('&')
}

// Where Browse is for this search: '/feed' plus the address above. A search
// with nothing chosen (Rent, and none of the other three) is plain '/feed',
// not '/feed?type=rent'. It matters for the way back from sign-in: a search
// in the address replaces a renter's own remembered search, so someone who
// set nothing as a visitor must come back to what they had, not to nothing.
export function browsePath(criteria, neighborhoods = []) {
  const q = searchToParams(criteria, neighborhoods)
  return q === '' || q === '?type=rent' ? '/feed' : '/feed' + q
}
