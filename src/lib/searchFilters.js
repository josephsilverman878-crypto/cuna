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
//
// `total` is the DATABASE's count of the whole search (null when it could
// not be read). With it the line says how much of the search the map shows:
// "Showing 180 of 214 Cunas". A Cuna with no map position is in the total
// and never on the map. A total below what is on the map is a race between
// two reads, so it is treated as not known. Without a total the three older
// lines are unchanged.
export function mapPinNote(shown, limit, read = shown, total = null, { area = false } = {}) {
  if (shown === 0) return 'No Cunas on the map yet'
  const full = Math.max(shown, Number(read) || 0) >= limit
  const all = total === null || total === undefined || total === '' ? null : Number(total)
  if (all !== null && Number.isFinite(all) && all >= shown) {
    const of = `Showing ${shown.toLocaleString('en-US')} of ${all.toLocaleString('en-US')} ${all === 1 ? 'Cuna' : 'Cunas'}`
    if (full && all > shown) return `${of}. Narrow your search to see the rest.`
    return area ? `${of} in your area` : of
  }
  if (full) return `Showing ${shown.toLocaleString('en-US')} Cunas on the map. Narrow your search to see them all.`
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
// The bedroom buttons of the search bar: press one for exactly that many,
// press a second for the range between them (pickBeds below). BEDS_OPTIONS
// above ("Studio+, 1+ ...") stays for the home page's plain form.
export const BEDS_BUTTONS = [
  { value: '', label: 'Any' }, { value: '0', label: 'Studio' }, { value: '1', label: '1' },
  { value: '2', label: '2' }, { value: '3', label: '3' }, { value: '4', label: '4+' },
]
// The amenities as the address writes them: the stored label in lower case,
// every run of other characters turned into '-'. { 'roof-deck': 'Roof deck' }
export const AMENITY_CODES = Object.freeze(Object.fromEntries(
  AMENITY_OPTIONS.map(a => [a.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), a]),
))

// The search function's price parameters are 32-bit integers, so a typed
// price stops here. There is no other top.
export const PRICE_CEILING = 2000000000
const SQFT_CEILING = 999999
const BEDS_CEILING = 20
const BATHS_CEILING = 20

// The whole filter set. Numbers are STRINGS and '' means off.
//   beds_min alone = "N or more"; beds_max is the top of a bedroom range.
//   move_in = "available by" this date, 'YYYY-MM-DD'.
export const EMPTY_FILTERS = Object.freeze({
  price_min: '', price_max: '', beds_min: '', beds_max: '', baths_min: '', sqft_min: '', move_in: '',
  amenities: [], pets: [], price_basis: 'gross', listing_type: 'rent',
})

// '' unless the text is a real calendar day written YYYY-MM-DD. Checked from
// its three numbers, never by parsing a date string (that shifts by time zone).
function realDate(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof text === 'string' ? text : '')
  if (!m) return ''
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3])
  if (y < 1900 || mo < 1 || mo > 12 || d < 1) return ''
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]
  return d <= days ? m[0] : ''
}

export function normalizeFilters(f) {
  const n = { ...EMPTY_FILTERS, ...(f || {}) }
  n.amenities = Array.isArray(n.amenities) ? n.amenities.filter(a => AMENITY_OPTIONS.includes(a)) : []
  n.pets = Array.isArray(n.pets) ? n.pets.filter(p => PETS_OPTIONS.some(o => o.value === p)) : []
  n.price_basis = n.price_basis === 'net' ? 'net' : 'gross'
  n.listing_type = n.listing_type === 'sale' ? 'sale' : 'rent'
  for (const k of ['price_min', 'price_max', 'beds_min', 'beds_max', 'baths_min', 'sqft_min']) {
    n[k] = n[k] === null || n[k] === undefined ? '' : String(n[k])
  }
  n.move_in = realDate(n.move_in)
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
  // A bedroom range is one filter, whichever ends are set.
  if (num(f.beds_min) !== null || num(f.beds_max) !== null) n++
  if (num(f.baths_min) !== null) n++
  if (num(f.sqft_min) !== null) n++
  if (f.move_in) n++
  if (f.amenities.length) n++
  if (f.pets.length) n++
  if ((neighborhoodIds || []).length) n++
  if (area) n++
  return n
}

// Filters as the search reads them and the saved_searches.filters column
// stores them: numbers as numbers, anything that is off left out. Prices
// stop at PRICE_CEILING and a size at 999,999. A bedroom top below the
// bedroom bottom means nothing, so it is left out.
export function filtersForServer(filters) {
  const f = normalizeFilters(filters)
  const out = {}
  const pmin = num(f.price_min), pmax = num(f.price_max)
  const bmin = num(f.beds_min), bmax = num(f.beds_max), bath = num(f.baths_min), sq = num(f.sqft_min)
  if (pmin !== null) out.price_min = Math.min(PRICE_CEILING, Math.max(0, Math.round(pmin)))
  if (pmax !== null) out.price_max = Math.min(PRICE_CEILING, Math.max(0, Math.round(pmax)))
  if (bmin !== null) out.beds_min = bmin
  if (bmax !== null && bmax >= 0 && (bmin === null || bmax >= bmin)) out.beds_max = Math.floor(bmax)
  if (bath !== null) out.baths_min = bath
  if (sq !== null) out.sqft_min = Math.min(SQFT_CEILING, Math.max(0, Math.round(sq)))
  if (f.move_in) out.move_in = f.move_in
  if (f.amenities.length) out.amenities = f.amenities
  if (f.pets.length) out.pets = f.pets
  if (f.price_basis === 'net' && f.listing_type !== 'sale' && (pmin !== null || pmax !== null)) out.price_basis = 'net'
  if (f.listing_type === 'sale') out.listing_type = 'sale'
  return out
}

// What a saved search stores. The alert matcher in the database reads a
// bedroom top and a move-in date only once it has been taught to (the
// owner's script 73; alertKeys() in savedSearches.js asks which it knows).
// `keys` is what it understands, a Set or an array; missing means none.
// A key it does not understand is left out, so an alert is never narrower
// than what was stored. beds_min is always kept.
export function filtersForAlerts(filters, keys) {
  const out = filtersForServer(filters)
  const known = new Set(keys || [])
  if (!known.has('beds_max')) delete out.beds_max
  if (!known.has('move_in')) delete out.move_in
  return out
}

// The one plain line the Save sheet adds when filtersForAlerts() left
// something out. '' when the whole search is stored.
export function alertsNote(filters, keys) {
  const f = filtersForServer(filters)
  const known = new Set(keys || [])
  const beds = f.beds_max !== undefined && !known.has('beds_max')
  const date = f.move_in !== undefined && !known.has('move_in')
  if (!beds && !date) return ''
  if (!beds) return 'Alerts cannot use a move-in date yet, so this search is saved with any move-in date.'
  const kept = f.beds_min !== undefined
  const as = kept ? `as ${bedsLabel(f.beds_min, '')}` : 'with any number of bedrooms'
  if (!date) return `Alerts cannot use a top number of bedrooms yet, so this search is saved ${as}.`
  return `Alerts cannot use a top number of bedrooms or a move-in date yet, so this search is saved ${as} ${kept ? 'with' : 'and'} any move-in date.`
}

// ---------- Price: the amounts on offer and the arrow steps ----------
// Rent moves by $1,000 up to $10,000 and by $10,000 after it; Buy by
// $100,000 up to $1,000,000 and by $1,000,000 after it. `listTop` is where
// the pick-an-amount list ends; typing or the arrow goes past it.
export const PRICE_STEPS = {
  rent: { small: 1000, turn: 10000, big: 10000, listTop: 100000 },
  sale: { small: 100000, turn: 1000000, big: 1000000, listTop: 20000000 },
}
const stepsFor = (type) => PRICE_STEPS[type === 'sale' ? 'sale' : 'rent']

// The amounts in the list, as numbers.
//   rent: 1000, 2000 ... 10000, 20000, 30000 ... 100000
//   sale: 100000, 200000 ... 1000000, 2000000 ... 20000000
export function pricePresets(type) {
  const s = stepsFor(type)
  const out = []
  for (let v = s.small; v < s.turn; v += s.small) out.push(v)
  for (let v = s.turn; v <= s.listTop; v += s.big) out.push(v)
  return out
}

// One press of an arrow. `value` is '' or a number or a digit string; `dir`
// is +1 or -1. Returns a digit string, or '' for "No min" / "No max".
//   up from ''        the small step             (rent 1000, sale 100000)
//   up, below turn    the next small step above  (2500 -> 3000, 9000 -> 10000)
//   up, turn or more  the next big step above    (10000 -> 20000, 15000 -> 20000)
//   down, above turn  the next big step below    (30000 -> 20000, 15000 -> 10000)
//   down, turn or less the next small step below (10000 -> 9000, 2500 -> 2000)
//   down to 0 or less, or down from ''           ''
// Never above PRICE_CEILING.
export function priceStep(type, value, dir) {
  const s = stepsFor(type)
  const v = num(typeof value === 'string' ? value.replace(/,/g, '').trim() : value)
  const up = Number(dir) > 0
  if (v === null || v < 0) return up ? String(s.small) : ''
  let next
  if (up) next = v < s.turn ? (Math.floor(v / s.small) + 1) * s.small : (Math.floor(v / s.big) + 1) * s.big
  else next = v > s.turn ? (Math.ceil(v / s.big) - 1) * s.big : (Math.ceil(v / s.small) - 1) * s.small
  if (next <= 0) return ''
  return String(Math.min(PRICE_CEILING, next))
}

// "Up to $4,500", "$2,000 or more", "$2,000 to $4,500", with " net" when
// rentals are compared by net effective rent. '' when no price is set.
export function priceLabel(filters) {
  const f = normalizeFilters(filters)
  const usd = (n) => '$' + n.toLocaleString('en-US')
  const pmin = num(f.price_min), pmax = num(f.price_max)
  if (pmin === null && pmax === null) return ''
  const net = f.price_basis === 'net' && f.listing_type !== 'sale' ? ' net' : ''
  return pmin !== null && pmax !== null ? `${usd(pmin)} to ${usd(pmax)}${net}`
    : pmin !== null ? `${usd(pmin)} or more${net}` : `Up to ${usd(pmax)}${net}`
}

// Rent <-> Buy. A rent and an asking price are not the same kind of number,
// so the price and its basis are cleared. The SAME object comes back when
// the type does not change, so a caller can tell nothing happened.
export function switchListingType(filters, nextType) {
  const next = nextType === 'sale' ? 'sale' : 'rent'
  const now = filters && filters.listing_type === 'sale' ? 'sale' : 'rent'
  if (filters && now === next) return filters
  return { ...normalizeFilters(filters), listing_type: next, price_min: '', price_max: '', price_basis: 'gross' }
}

// The header's Rent and Buy links, pressed inside the app: the same search
// with only its kind changed (and, as above, the price cleared when the
// kind really changes). Neighborhoods, a drawn area, beds and the rest
// stay. The SAME object comes back when the kind is already that one, so
// pressing the link that is lit is no change at all.
export function kindOnlySearch(criteria, nextType) {
  const filters = switchListingType(criteria.filters, nextType)
  if (filters === criteria.filters) return criteria
  const sort = filters.listing_type === 'sale' && criteria.sort === 'net_asc' ? DEFAULT_SORT : criteria.sort
  return { ...criteria, filters, sort }
}

// ---------- Bedrooms and bathrooms ----------
// The bedroom range as numbers: { lo, hi }, each null when not set. A top
// below the bottom means nothing and is dropped, as filtersForServer does.
function bedRange(min, max) {
  let lo = num(min), hi = num(max)
  if (lo !== null && lo < 0) lo = null
  if (hi !== null && (hi < 0 || (lo !== null && hi < lo))) hi = null
  return { lo, hi: hi === null ? null : Math.floor(hi) }
}

// The BEDS_BUTTONS values drawn as selected: every button from the bottom
// to the top; with no top, from the bottom up to "4+" (so an old "2+" search
// lights 2, 3 and 4+). Nothing set lights "Any".
export function bedsSelected({ beds_min, beds_max } = {}) {
  const { lo, hi } = bedRange(beds_min, beds_max)
  if (lo === null && hi === null) return ['']
  const from = lo === null ? 0 : lo
  const on = []
  for (const n of [0, 1, 2, 3]) if (n >= from && (hi === null || n <= hi)) on.push(String(n))
  if (hi === null || hi >= 4) on.push('4')
  return on
}

// One press of a bedroom button. Returns the next { beds_min, beds_max }.
//   "Any"                                  both off
//   nothing picked, or a range picked      exactly the pressed one ("4+" has no top)
//   one picked, a different one pressed    the range between them (no top when it reaches "4+")
//   the one picked, pressed again          both off
export function pickBeds({ beds_min, beds_max } = {}, pressed) {
  const off = { beds_min: '', beds_max: '' }
  const p = String(pressed ?? '')
  if (!BEDS_BUTTONS.some(b => b.value === p) || p === '') return off
  const exactly = (v) => (v === '4' ? { beds_min: '4', beds_max: '' } : { beds_min: v, beds_max: v })
  const on = bedsSelected({ beds_min, beds_max })
  if (on.length !== 1 || on[0] === '') return exactly(p)
  if (on[0] === p) return off
  const lo = Math.min(Number(on[0]), Number(p)), hi = Math.max(Number(on[0]), Number(p))
  return { beds_min: String(lo), beds_max: hi >= 4 ? '' : String(hi) }
}

// Bedrooms in words. `style` is 'long' (buttons, chips, headings), 'short'
// (the one-line summary of a search) or 'ask' (the sentence for Ask Cuna).
function bedsWords(min, max, style) {
  const { lo, hi } = bedRange(min, max)
  if (lo === null && hi === null) return ''
  // One number with no top prints as it was given, as it always has.
  const raw = String(min ?? '').trim()
  const one = (n) => (style === 'long' ? (n === 1 ? '1 bed' : `${n} beds`) : style === 'short' ? `${n} bed` : `${n} bedroom`)
  const studio = style === 'long' ? 'Studio' : 'studio'
  if (hi === null) {
    if (lo === 0) return style === 'long' ? 'Studio or larger' : style === 'short' ? 'studio+' : 'studio or larger'
    return style === 'long' ? `${raw}+ beds` : style === 'short' ? `${raw}+ bed` : `${lo}+ bedroom`
  }
  if (lo === null) return hi === 0 ? studio : `${style === 'long' ? 'Up to' : 'up to'} ${one(hi)}`
  if (lo === hi) return lo === 0 ? studio : one(lo)
  return `${lo === 0 ? studio : lo} to ${one(hi)}`
}

// "Studio", "1 bed", "2 beds", "Studio to 2 beds", "2 to 3 beds", "2+ beds",
// "Studio or larger", "Up to 2 beds". With { short: true }: "studio",
// "2 bed", "studio to 2 bed", "2 to 3 bed", "2+ bed", "studio+",
// "up to 2 bed". '' when no bedroom filter is set.
export function bedsLabel(min, max, { short = false } = {}) {
  return bedsWords(min, max, short ? 'short' : 'long')
}

// "1.5+ baths"; with { short: true } "1.5+ bath". '' when not set.
export function bathsLabel(min, { short = false } = {}) {
  if (num(min) === null) return ''
  return `${String(min).trim()}+ ${short ? 'bath' : 'baths'}`
}

// The "at least this many bedrooms" box, one press of an arrow: '' up is
// '1', then one more each press up to 20; down from 1 (or less) is ''.
export function stepBeds(value, dir) {
  const v = num(value)
  const up = Number(dir) > 0
  if (v === null) return up ? '1' : ''
  const next = Math.floor(v) + (up ? 1 : -1)
  if (next < 1) return ''
  return String(Math.min(BEDS_CEILING, next))
}

// The bathroom box moves by 1 and keeps a half: 1 -> 2, 1.5 -> 2.5,
// 2.5 -> 1.5. Anything below 1 is '', and it stops at 20.
export function stepBaths(value, dir) {
  const v = num(cleanBaths(value))
  const up = Number(dir) > 0
  if (v === null) return up ? '1' : ''
  const next = v + (up ? 1 : -1)
  if (next < 1) return ''
  return String(Math.min(BATHS_CEILING, next))
}

// Typed text -> '' or a number in halves from 1 to 20, as a string:
// '2' -> '2', '2.4' -> '2.5', '0.2' -> '', 'abc' -> ''.
export function cleanBaths(text) {
  const v = num(typeof text === 'string' ? text.trim() : text)
  if (v === null) return ''
  const half = Math.round(v * 2) / 2
  if (half < 1) return ''
  return String(Math.min(BATHS_CEILING, half))
}

// "Mar 1", and "Mar 1, 2028" when the year is not this one. Month names
// from a list, so every browser writes the same words.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function moveInLabel(date, thisYear = new Date().getFullYear()) {
  const d = realDate(date)
  if (!d) return ''
  const [y, m, day] = d.split('-').map(Number)
  return `${MONTHS[m - 1]} ${day}${y === thisYear ? '' : ', ' + y}`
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
  const beds = bedsLabel(f.beds_min, f.beds_max, { short: true })
  if (beds) parts.push(beds)
  if (num(f.baths_min) !== null) parts.push(bathsLabel(f.baths_min, { short: true }))
  if (num(f.sqft_min) !== null) parts.push(`${num(f.sqft_min).toLocaleString()}+ sqft`)
  if (f.move_in) parts.push(`available by ${moveInLabel(f.move_in)}`)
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
//   names: the chosen neighborhoods as [{ id, name }]. An entry may instead
//          carry `ids: [...]` (and `label`, `key`), as selectionChips() in
//          areaGroups.js gives for "All Brooklyn": ONE chip that removes
//          every one of those ids.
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

  const price = priceLabel(f)
  if (price) chips.push({ key: 'price', label: price, patch: without({ price_min: '', price_max: '', price_basis: 'gross' }) })
  // One chip for the bedroom range; taking it off clears both ends.
  const beds = bedsLabel(f.beds_min, f.beds_max)
  if (beds) chips.push({ key: 'beds', label: beds, patch: without({ beds_min: '', beds_max: '' }) })
  if (num(f.baths_min) !== null) chips.push({ key: 'baths', label: bathsLabel(f.baths_min), patch: without({ baths_min: '' }) })
  if (num(f.sqft_min) !== null) {
    chips.push({ key: 'sqft', label: `${num(f.sqft_min).toLocaleString('en-US')}+ sqft`, patch: without({ sqft_min: '' }) })
  }
  if (f.move_in) chips.push({ key: 'move_in', label: `Available by ${moveInLabel(f.move_in)}`, patch: without({ move_in: '' }) })
  for (const p of f.pets) {
    chips.push({ key: `pets:${p}`, label: PETS_OPTIONS.find(o => o.value === p)?.label || p, patch: without({ pets: f.pets.filter(x => x !== p) }) })
  }
  for (const a of f.amenities) {
    chips.push({ key: `amenity:${a}`, label: a, patch: without({ amenities: f.amenities.filter(x => x !== a) }) })
  }
  const idsOf = (n) => (Array.isArray(n.ids) ? n.ids : [n.id])
  const hoods = (names || []).filter(n => n && (Array.isArray(n.ids) ? n.ids.length > 0 : n.id !== undefined && n.id !== null))
  for (const n of hoods) {
    const mine = idsOf(n)
    chips.push({
      key: `hood:${n.key ?? n.id ?? mine[0]}`, label: n.name || n.label || 'Neighborhood',
      patch: { neighborhoodIds: hoods.filter(x => x !== n).flatMap(idsOf).filter(id => !mine.includes(id)) },
    })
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
// The words both Ask Cuna sentences are made of (otherSitesAsk and
// askCunaAsk below), so a search is put into words in ONE way: the bedrooms,
// rent or sale, the place, and the list after the comma.
function askPieces(filters, names) {
  const f = normalizeFilters(filters)
  const sale = f.listing_type === 'sale'
  const usd = (n) => '$' + Math.round(n).toLocaleString('en-US')
  const beds = bedsWords(f.beds_min, f.beds_max, 'ask')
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
  if (num(f.baths_min) !== null) parts.push(bathsLabel(f.baths_min))
  if (num(f.sqft_min) !== null) parts.push(`${Math.round(num(f.sqft_min)).toLocaleString('en-US')}+ sq ft`)
  if (f.move_in) parts.push(`available by ${moveInLabel(f.move_in)}`)
  for (const p of f.pets) parts.push((PETS_OPTIONS.find(o => o.value === p)?.label || p).toLowerCase())
  if (f.amenities.length) parts.push('with ' + f.amenities.map(a => a.toLowerCase()).join(', '))
  return { sale, beds, where, parts }
}
export function otherSitesAsk(filters, names = []) {
  const { sale, beds, where, parts } = askPieces(filters, names)
  const kind = sale ? 'homes for sale' : 'rentals'
  const what = beds ? `${beds} ${kind}` : kind
  return `Search other sites for ${what} in ${where}${parts.length ? ', ' + parts.join(', ') : ''}.`
}

// "Ask Cuna about this search", on Browse and on each saved search: the
// search on screen as the person's own first message to Ask Cuna, about
// Cuna's own places. The same words as the sentence above, in the same
// order; facts about the place only.
//   'Show me 2 bedroom Cunas for rent in Park Slope, up to $4,500.'
// A drawn map area cannot be put in words, so it is left out, and where the
// search has one the note below shows under the button.
export const ASK_CUNA_LABEL = 'Ask Cuna about this search'
export const ASK_CUNA_AREA_NOTE = 'Ask Cuna cannot use a drawn area. It asks about the rest of this search.'
export function askCunaAsk(filters, names = []) {
  const { sale, beds, where, parts } = askPieces(filters, names)
  return `Show me ${beds ? beds + ' ' : ''}Cunas for ${sale ? 'sale' : 'rent'} in ${where}${parts.length ? ', ' + parts.join(', ') : ''}.`
}

// What "Clear all" applies: every filter off, Rent / Buy kept.
export function clearFiltersPatch(filters) {
  const f = normalizeFilters(filters)
  return { filters: { ...EMPTY_FILTERS, listing_type: f.listing_type }, neighborhoodIds: [], area: null }
}

// ---------- Whole boroughs ----------
// "All Brooklyn" is every neighborhood of the borough. The boroughs are
// read from the rows this file is handed (the list from listNeighborhoods()),
// so it needs no import. A borough's address name is its name in lower case
// with '-' for spaces: 'staten-island'. A borough counts as whole only when
// it has at least two neighborhoods in the list: one picked neighborhood is
// always just that neighborhood.
const boroSlug = (name) => String(name || '').trim().toLowerCase().replace(/\s+/g, '-')

// [{ slug, name, ids }] in the order the boroughs first appear in the list.
function boroughsIn(neighborhoods) {
  const map = new Map()
  for (const n of neighborhoods || []) {
    if (!n || n.id === undefined || n.id === null || !n.borough) continue
    if (n.kind && n.kind !== 'neighborhood') continue
    const slug = boroSlug(n.borough)
    if (!map.has(slug)) map.set(slug, { slug, name: n.borough, ids: [] })
    map.get(slug).ids.push(n.id)
  }
  return [...map.values()]
}

// Splits picked ids into the boroughs that are wholly picked and the rest.
function splitBoroughs(ids, neighborhoods) {
  const picked = new Set(ids || [])
  const whole = boroughsIn(neighborhoods).filter(b => b.ids.length >= 2 && b.ids.every(id => picked.has(id)))
  const covered = new Set(whole.flatMap(b => b.ids))
  return { whole, rest: [...picked].filter(id => !covered.has(id)) }
}

// ---------- The heading over the results ----------
// Where the search looks, in words, for resultsHeading():
//   nothing picked -> 'New York City'      one -> its name      two -> 'Park Slope and Gowanus'
//   the whole of a borough -> 'Brooklyn'   whole boroughs only -> 'Brooklyn and Queens'
//   anything else with three or more -> '3 neighborhoods' (never the borough: that would overstate it)
//   a drawn area alone -> 'your drawn area'   an area plus neighborhoods -> 'the places you picked'
export function placeLabel(ids, list, area) {
  const picked = [...new Set(ids || [])]
  if (area) return picked.length ? 'the places you picked' : 'your drawn area'
  if (picked.length === 0) return 'New York City'
  const join = (words) => (words.length <= 2 ? words.join(' and ') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`)
  const { whole, rest } = splitBoroughs(picked, list)
  if (whole.length && rest.length === 0) return join(whole.map(b => b.name))
  if (whole.length === 0 && picked.length <= 2) {
    const names = picked.map(id => (list || []).find(n => n && n.id === id)?.name).filter(Boolean)
    if (names.length === picked.length) return join(names)
  }
  return picked.length === 1 ? '1 neighborhood' : `${picked.length} neighborhoods`
}

// "214 Cunas for rent in Brooklyn", "1 Cuna for sale in Park Slope",
// "0 Cunas for rent in Park Slope". When the count could not be read there
// is no number, never a guessed one: "Cunas for rent in Brooklyn".
export function resultsHeading(count, listingType, place) {
  const kind = listingType === 'sale' ? 'for sale' : 'for rent'
  const where = place || 'New York City'
  const n = count === null || count === undefined || count === '' ? null : Number(count)
  if (n === null || !Number.isFinite(n) || n < 0) return `Cunas ${kind} in ${where}`
  return `${n.toLocaleString('en-US')} ${n === 1 ? 'Cuna' : 'Cunas'} ${kind} in ${where}`
}

// ---------- A search in the address ----------
// Browse keeps its search in the address, so Back works and a link can be
// shared. The front page's search bar, the neighborhood pages, the chat and
// the way back from sign-in all write the same form:
//   /feed?type=rent&hood=park-slope,gowanus&price_max=4500&beds_min=1&beds_max=2
// These fifteen names, always in this order, are the whole contract. `type`
// is always written; each of the others only when it is set.
//   type       rent | sale
//   hood       neighborhood slugs, comma separated (an id from an older link is read too)
//   boro       whole boroughs: manhattan, bronx, brooklyn, queens, staten-island
//   price_min  whole dollars, 1 to 2000000000        price_max  the same
//   beds_min   0 to 20 (0 = studio)                  beds_max   0 to 20, not below beds_min
//   baths_min  1 to 20 in halves                     sqft_min   1 to 999999
//   pets       allowed, cats_only, none              amenities  the codes of AMENITY_CODES
//   move_in    YYYY-MM-DD, a real date               basis      net (rent only, and only with a price)
//   area       the drawn area: lng,lat;lng,lat;... 5 decimals, 3 to 60 corners, ring not closed
//   sort       a SORTS id other than the default; net_asc never for Buy
// The four older names (type, hood, price_max, beds_min) keep their order,
// so every address the older writer produced is still produced byte for
// byte. A value that is not understood is left out, never guessed.
export const SEARCH_PARAMS = [
  'type', 'hood', 'boro', 'price_min', 'price_max', 'beds_min', 'beds_max', 'baths_min', 'sqft_min',
  'pets', 'amenities', 'move_in', 'basis', 'area', 'sort',
]
const AREA_MIN_CORNERS = 3
const AREA_MAX_CORNERS = 60

// True when any of the fifteen is in the address, with or without a value.
export function hasSearchParams(params) {
  return Boolean(params) && SEARCH_PARAMS.some(k => params.has(k))
}

const wholeIn = (text, lo, hi, pattern = /^(0|[1-9]\d*)$/) => {
  if (!pattern.test(text)) return ''
  const n = Number(text)
  return n >= lo && n <= hi ? String(n) : ''
}
const round5 = (n) => Number(n.toFixed(5))

// 'lng,lat;lng,lat;...' -> a GeoJSON Polygon with its ring closed, or null.
function areaFromText(text) {
  if (!text) return null
  let pts = []
  for (const pair of text.split(';')) {
    const m = /^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,2}(?:\.\d+)?)$/.exec(pair)
    if (!m) return null
    const lng = Number(m[1]), lat = Number(m[2])
    if (Math.abs(lng) > 180 || Math.abs(lat) > 90) return null
    pts.push([round5(lng), round5(lat)])
  }
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts = pts.slice(0, -1)
  if (pts.length < AREA_MIN_CORNERS || pts.length > AREA_MAX_CORNERS) return null
  return { type: 'Polygon', coordinates: [[...pts, pts[0]]] }
}

// A drawn area (GeoJSON Polygon) -> 'lng,lat;lng,lat;...', or '' when it
// cannot be written (not a polygon, or more than 60 corners).
function areaToText(area) {
  const ring = area && area.type === 'Polygon' && Array.isArray(area.coordinates) ? area.coordinates[0] : null
  if (!Array.isArray(ring)) return ''
  let pts = []
  for (const p of ring) {
    if (!Array.isArray(p) || !Number.isFinite(Number(p[0])) || !Number.isFinite(Number(p[1]))) return ''
    if (Math.abs(Number(p[0])) > 180 || Math.abs(Number(p[1])) > 90) return ''
    pts.push([round5(Number(p[0])), round5(Number(p[1]))])
  }
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts = pts.slice(0, -1)
  if (pts.length < AREA_MIN_CORNERS || pts.length > AREA_MAX_CORNERS) return ''
  return pts.map(p => p[0] + ',' + p[1]).join(';')
}

// Reads the address. `params` is anything with .get() and .has()
// (URLSearchParams); `neighborhoods` is the list from listNeighborhoods().
// Returns null when the address asks for no search (so Browse opens as it
// always has), otherwise { filters, neighborhoodIds, area, sort } with every
// filter the address does not name off. `area` is null or a GeoJSON Polygon
// with its ring closed; `sort` is null when the address names none.
export function searchFromParams(params, neighborhoods = []) {
  if (!params) return null
  const raw = (k) => { const v = params.get(k); return typeof v === 'string' ? v : '' }
  const list = (k) => raw(k).split(',').filter(Boolean)
  const rows = neighborhoods || []

  const typeRaw = raw('type')
  const type = typeRaw === 'sale' || typeRaw === 'rent' ? typeRaw : null
  const sale = type === 'sale'

  // Slugs from the search bar, or an id from an older link; then whole boroughs.
  const ids = []
  const add = (id) => { if (!ids.includes(id)) ids.push(id) }
  for (const name of list('hood')) {
    const hood = rows.find(n => n && (n.slug === name || n.id === name))
    if (hood) add(hood.id)
  }
  const boroughs = boroughsIn(rows)
  for (const slug of list('boro')) for (const id of boroughs.find(b => b.slug === slug)?.ids || []) add(id)

  const priceMin = wholeIn(raw('price_min'), 1, PRICE_CEILING, /^\d{1,10}$/)
  const priceMax = wholeIn(raw('price_max'), 1, PRICE_CEILING, /^\d{1,10}$/)
  const bedsMin = wholeIn(raw('beds_min'), 0, BEDS_CEILING)
  const bedsTop = wholeIn(raw('beds_max'), 0, BEDS_CEILING)
  const bedsMax = bedsTop !== '' && bedsMin !== '' && Number(bedsTop) < Number(bedsMin) ? '' : bedsTop
  const bathsRaw = raw('baths_min')
  const baths = /^[1-9]\d?(\.5)?$/.test(bathsRaw) && Number(bathsRaw) <= BATHS_CEILING ? String(Number(bathsRaw)) : ''
  const sqft = wholeIn(raw('sqft_min'), 1, SQFT_CEILING, /^\d{1,6}$/)
  const petsAsked = list('pets')
  const pets = PETS_OPTIONS.map(o => o.value).filter(v => petsAsked.includes(v))
  const codes = list('amenities')
  const amenities = AMENITY_OPTIONS.filter(a => codes.some(c => AMENITY_CODES[c] === a))
  const moveIn = realDate(raw('move_in'))
  const net = raw('basis') === 'net' && !sale && (priceMin !== '' || priceMax !== '')
  const area = areaFromText(raw('area'))
  const sortRaw = raw('sort')
  const sort = SORTS.some(s => s.id === sortRaw) && !(sale && sortRaw === 'net_asc') ? sortRaw : null

  const any = type || ids.length || priceMin || priceMax || bedsMin || bedsMax || baths || sqft
    || pets.length || amenities.length || moveIn || area || sort
  if (!any) return null
  return {
    filters: normalizeFilters({
      ...EMPTY_FILTERS, listing_type: type || 'rent', price_min: priceMin, price_max: priceMax, beds_min: bedsMin, beds_max: bedsMax,
      baths_min: baths, sqft_min: sqft, pets, amenities, move_in: moveIn, price_basis: net ? 'net' : 'gross',
    }),
    neighborhoodIds: ids,
    area,
    sort,
  }
}

// Writes the address for a search ({ filters, neighborhoodIds, area, sort }):
// '' when there is no search to write, otherwise '?type=..' followed by the
// other names in the order of SEARCH_PARAMS, each only when set. What is
// written is what the search itself uses (filtersForServer), so a price over
// the ceiling is written as the ceiling. A wholly picked borough is written
// once, as `boro`; its neighborhoods are not repeated in `hood`. The other
// neighborhoods are written by slug (by id when a row has no slug), A to Z,
// so the same picks always give the same address. A neighborhood the list
// does not know, and a value the reader would not take, are left out.
export function searchToParams(criteria, neighborhoods = []) {
  if (!criteria) return ''
  const f = normalizeFilters(criteria.filters)
  const s = filtersForServer(f)
  const sale = f.listing_type === 'sale'
  const parts = ['type=' + (sale ? 'sale' : 'rent')]
  const put = (k, v) => { if (v !== '' && v !== null && v !== undefined) parts.push(k + '=' + v) }
  const whole = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? String(v) : '')

  const { whole: boros, rest } = splitBoroughs(criteria.neighborhoodIds, neighborhoods)
  const names = rest
    .map(id => (neighborhoods || []).find(n => n && n.id === id))
    .map(hood => (hood ? String(hood.slug || hood.id || '') : ''))
    .filter(Boolean)
    .sort()
  put('hood', names.map(encodeURIComponent).join(','))
  put('boro', boros.map(b => encodeURIComponent(b.slug)).join(','))

  put('price_min', whole(s.price_min, 1, PRICE_CEILING))
  put('price_max', whole(s.price_max, 1, PRICE_CEILING))
  const bedsMin = whole(s.beds_min, 0, BEDS_CEILING)
  put('beds_min', bedsMin)
  put('beds_max', whole(s.beds_max, bedsMin === '' ? 0 : Number(bedsMin), BEDS_CEILING))
  put('baths_min', Number.isInteger(s.baths_min * 2) && s.baths_min >= 1 && s.baths_min <= BATHS_CEILING ? String(s.baths_min) : '')
  put('sqft_min', whole(s.sqft_min, 1, SQFT_CEILING))
  put('pets', PETS_OPTIONS.map(o => o.value).filter(v => f.pets.includes(v)).join(','))
  put('amenities', Object.keys(AMENITY_CODES).filter(code => f.amenities.includes(AMENITY_CODES[code])).join(','))
  put('move_in', f.move_in)
  put('basis', s.price_basis === 'net' && (parts.some(p => p.startsWith('price_'))) ? 'net' : '')
  put('area', areaToText(criteria.area))
  const sort = criteria.sort
  put('sort', SORTS.some(x => x.id === sort) && sort !== DEFAULT_SORT && !(sale && sort === 'net_asc') ? sort : '')

  return '?' + parts.join('&')
}

// Where Browse is for this search: '/feed' plus the address above. A search
// with nothing chosen (Rent, and none of the other names) is plain '/feed',
// not '/feed?type=rent'. It matters for the way back from sign-in: a search
// in the address replaces a renter's own remembered search, so someone who
// set nothing as a visitor must come back to what they had, not to nothing.
// { map: true } adds the map view: '/feed?map=1', '/feed?type=sale&map=1'.
// The view is not part of the search.
export function browsePath(criteria, neighborhoods = [], { map = false } = {}) {
  const q = searchToParams(criteria, neighborhoods)
  if (q === '' || q === '?type=rent') return map ? '/feed?map=1' : '/feed'
  return '/feed' + q + (map ? '&map=1' : '')
}

// Does the address name the same search as `criteria`? Both are written out
// in the one canonical form and compared, so the order of the names, a
// borough spelled out as its neighborhoods, and `map` make no difference.
// An address with no search in it equals the empty Rent search.
export function sameSearchAddress(params, criteria, neighborhoods = []) {
  const EMPTY = '?type=rent'
  const asked = searchFromParams(params, neighborhoods)
  const a = asked ? searchToParams(asked, neighborhoods) : EMPTY
  const b = criteria ? searchToParams(criteria, neighborhoods) : EMPTY
  return a === b
}
