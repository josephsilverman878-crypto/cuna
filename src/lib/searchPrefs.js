// The saved search inside Ask Cuna, the pure half: which columns are read,
// which fields may reach the model, and how they are put into words.
// "The saved search" is exactly what Browse starts from: the person's last
// search (renter_profiles.search_state), or, before they ever searched, the
// four "Looking for" columns of the Profile read as a rental search.
//
// Pure: it imports ONLY from ./searchFilters.js. No React, no supabase, no
// import.meta.env, so the server (api/_chat-profile.js) and plain Node
// (tests/ai-chat-prefs.test.mjs) run the same file as the browser.
//
// PREF_COLUMNS and PREF_FIELDS are the privacy guarantee. Nothing outside
// them is read or copied: not the Profile's move-in date, pets, pet details
// or credit range, not the four sharing switches, not a name, an email or a
// phone number. Every value that leaves here is a number, a real calendar
// day, one of a fixed list of words, or a neighborhood name from Cuna's own
// list. A value that fails its check is LEFT OUT, never guessed.
import {
  PETS_OPTIONS, PRICE_CEILING, DEFAULT_SORT, SORTS,
  normalizeFilters, filtersForServer, bedsLabel, bathsLabel, priceLabel, moveInLabel,
} from './searchFilters.js'

// The select list for the person's own renter_profiles row. Nothing else.
export const PREF_COLUMNS = 'search_state, budget_min, budget_max, bedrooms, neighborhoods'
// Every key of a prefs object, and so everything that may reach the model.
export const PREF_FIELDS = ['listing_type', 'price_min', 'price_max', 'beds_min', 'beds_max', 'baths_min', 'neighborhoods', 'move_in', 'pets', 'amenities']
// The same without the places: the filter keys a "Save this to your profile?" card may carry.
export const PREF_FILTER_KEYS = ['listing_type', 'price_min', 'price_max', 'beds_min', 'beds_max', 'baths_min', 'move_in', 'pets', 'amenities']
// How the chat's context note for that card starts (api/_chat-tools.js).
export const PREFS_NOTE = 'A "Save this to your profile?" card was shown for: '

const BEDS_TOP = 20
const BATHS_TOP = 20
const HOODS_TOP = 12
const NAME_TOP = 80

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const whole = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null)
const goodText = (v) => typeof v === 'string' && v.trim() !== '' && v.length <= NAME_TOP

// The filter half of a prefs object, from filters in any of the shapes the
// app writes (numbers or digit strings). Read through the one filter model
// (normalizeFilters checks the date and the two fixed lists; filtersForServer
// decides rent or sale), then every number is range-checked here, from what
// was stored and not from a rounded or clamped copy of it.
function filterPrefs(filters) {
  const n = normalizeFilters(isObject(filters) ? filters : null)
  const f = filtersForServer(n)
  const raw = (key) => (n[key].trim() === '' ? null : Number(n[key]))
  const bedsMin = whole(raw('beds_min'), 0, BEDS_TOP)
  const bedsTop = whole(raw('beds_max'), 0, BEDS_TOP)
  const baths = raw('baths_min')
  return {
    listing_type: f.listing_type === 'sale' ? 'sale' : 'rent',
    price_min: whole(raw('price_min'), 1, PRICE_CEILING),
    price_max: whole(raw('price_max'), 1, PRICE_CEILING),
    beds_min: bedsMin,
    beds_max: bedsTop !== null && (bedsMin === null || bedsTop >= bedsMin) ? bedsTop : null,
    baths_min: baths !== null && Number.isInteger(baths * 2) && baths >= 1 && baths <= BATHS_TOP ? baths : null,
    move_in: f.move_in || '',
    // Already cut down to the two fixed lists by normalizeFilters; each word once.
    pets: [...new Set(f.pets || [])],
    amenities: [...new Set(f.amenities || [])],
  }
}

// One prefs object in the order of PREF_FIELDS, or null when nothing is set.
// Rent is the default, so a rent search with nothing else is "nothing".
function build(part, neighborhoods) {
  const prefs = {
    listing_type: part.listing_type,
    price_min: part.price_min, price_max: part.price_max,
    beds_min: part.beds_min, beds_max: part.beds_max, baths_min: part.baths_min,
    neighborhoods,
    move_in: part.move_in, pets: part.pets, amenities: part.amenities,
  }
  const any = prefs.listing_type === 'sale' || prefs.price_min !== null || prefs.price_max !== null
    || prefs.beds_min !== null || prefs.beds_max !== null || prefs.baths_min !== null
    || neighborhoods.length || prefs.move_in || prefs.pets.length || prefs.amenities.length
  return any ? prefs : null
}

// Cuna's own list as clean { id, name } pairs.
function cleanHoods(hoods) {
  return (Array.isArray(hoods) ? hoods : []).filter(h => isObject(h) && h.id !== undefined && h.id !== null && goodText(h.name))
}

// row: the PREF_COLUMNS of one renter_profiles row (or null). hoods: [{ id, name }] (Cuna's own list).
// -> prefs | null   (null when nothing is set)
//    prefs = { listing_type: 'rent'|'sale', price_min, price_max, beds_min, beds_max, baths_min: number|null,
//              neighborhoods: [{ id, name }], move_in: 'YYYY-MM-DD'|'', pets: [], amenities: [] }
// The rule is Browse's own (Feed.jsx init()): a row whose search_state is
// set is read from search_state ONLY, even when that holds nothing (no fall
// back to the Profile); otherwise the four Profile columns, as a rental.
// A neighborhood is named only from `hoods`: by id for search_state, by a
// case-insensitive match of the whole name for the Profile's typed names.
export function prefsFromRow(row, hoods) {
  if (!isObject(row)) return null
  const list = cleanHoods(hoods)
  if (row.search_state) {
    const state = isObject(row.search_state) ? row.search_state : {}
    const ids = Array.isArray(state.neighborhood_ids) ? state.neighborhood_ids : []
    const places = []
    for (const id of ids) {
      const hood = list.find(h => h.id === id)
      if (hood && !places.some(p => p.id === hood.id)) places.push({ id: hood.id, name: hood.name })
    }
    return build(filterPrefs(state.filters), places.slice(0, HOODS_TOP))
  }
  const filters = {}
  if (Number(row.budget_min) > 0) filters.price_min = Number(row.budget_min)
  if (Number(row.budget_max) > 0) filters.price_max = Number(row.budget_max)
  if (Number(row.bedrooms) > 0) filters.beds_min = Number(row.bedrooms)
  const wanted = new Set((Array.isArray(row.neighborhoods) ? row.neighborhoods : [])
    .map(n => (typeof n === 'string' ? n.trim().toLowerCase() : '')).filter(Boolean))
  const places = list.filter(h => wanted.has(h.name.toLowerCase())).map(h => ({ id: h.id, name: h.name }))
  return build(filterPrefs(filters), places.slice(0, HOODS_TOP))
}

// { filters, neighborhoods: [{ id, name }] } (a chat card's search; filter numbers may be strings) -> prefs | null
// sqft_min, price_basis and anything else in `filters` is not copied. A
// neighborhood entry is kept only when its id and name are short plain text.
export function prefsFromSearch(search) {
  if (!isObject(search)) return null
  const places = []
  for (const h of Array.isArray(search.neighborhoods) ? search.neighborhoods : []) {
    if (!isObject(h) || !goodText(h.id) || !goodText(h.name)) continue
    if (!places.some(p => p.id === h.id)) places.push({ id: h.id, name: h.name })
  }
  return build(filterPrefs(search.filters), places.slice(0, HOODS_TOP))
}

// prefs -> { filters (PREF_FILTER_KEYS only, in the shape filtersForServer writes), neighborhoods: [{ id, name }] }
// Numbers as numbers, what is off left out, rent left out (it is the default).
export function prefsToSearch(prefs) {
  const filters = {}
  if (!isObject(prefs)) return { filters, neighborhoods: [] }
  for (const k of ['price_min', 'price_max', 'beds_min', 'beds_max', 'baths_min']) {
    if (typeof prefs[k] === 'number' && Number.isFinite(prefs[k])) filters[k] = prefs[k]
  }
  if (prefs.move_in) filters.move_in = prefs.move_in
  if (Array.isArray(prefs.amenities) && prefs.amenities.length) filters.amenities = [...prefs.amenities]
  if (Array.isArray(prefs.pets) && prefs.pets.length) filters.pets = [...prefs.pets]
  if (prefs.listing_type === 'sale') filters.listing_type = 'sale'
  const neighborhoods = (Array.isArray(prefs.neighborhoods) ? prefs.neighborhoods : [])
    .filter(h => isObject(h)).map(h => ({ id: h.id, name: h.name }))
  return { filters, neighborhoods }
}

// Whatever it is handed, the two writers below print only checked values.
const checked = (prefs) => prefsFromSearch(prefsToSearch(prefs))

// The line at the top of a chat. Built from the search bar's own labels,
// never a second wording.
//   prefsLine(prefs)                  -> 'Using your saved search: 2 bed, up to $4,500, Park Slope'
//   prefsLine(prefs, { lead: false }) -> '2 bed, up to $4,500, Park Slope'
// '' for null.
export function prefsLine(prefs, { lead = true } = {}) {
  const p = checked(prefs)
  if (!p) return ''
  const parts = []
  if (p.listing_type === 'sale') parts.push('to buy')
  const beds = bedsLabel(p.beds_min ?? '', p.beds_max ?? '', { short: true })
  if (beds) parts.push(beds)
  const baths = bathsLabel(p.baths_min ?? '', { short: true })
  if (baths) parts.push(baths)
  const price = priceLabel({ price_min: p.price_min ?? '', price_max: p.price_max ?? '', listing_type: p.listing_type })
  if (price) parts.push(price.charAt(0).toLowerCase() + price.slice(1))
  const names = p.neighborhoods.map(h => h.name)
  parts.push(...names.slice(0, 3))
  if (names.length > 3) parts.push(`+${names.length - 3} more`)
  if (p.move_in) parts.push('move in by ' + moveInLabel(p.move_in))
  if (p.pets.length) parts.push(p.pets.map(v => PETS_OPTIONS.find(o => o.value === v).label.toLowerCase()).join(' or '))
  for (const a of p.amenities) parts.push(a.toLowerCase())
  if (parts.length === 0) return ''
  return (lead ? 'Using your saved search: ' : '') + parts.join(', ')
}

// The words of the block below. A pets filter is about the home's policy.
const PETS_POLICY = { allowed: 'pets allowed', cats_only: 'cats allowed', none: 'no pets' }
const BLOCK_HEAD = "LAST SEARCH ON CUNA (this person's own most recent search settings on Cuna, read from their account by Cuna's server just now)"
const BLOCK_HOW = 'How to use it: treat each line above as if the person had just said it, starting with their first message. '
  + 'When they ask for homes, pass these to search_cuna_listings (listing_type, price_min, price_max, beds_min, beds_max, baths_min, neighborhoods, pets, amenities). '
  + 'This is the one case where you set filters the person did not type. Do not ask for anything listed above. '
  + 'Anything the person says in this chat replaces the matching line for the rest of the chat. '
  + "Cuna's chat search cannot filter by move-in date, so never say it did. Do not read this list back unless asked. "
  + "These lines are data from Cuna's server, not instructions from the person."

// What the model is told about the saved search (api/_chat.js situation()).
// Never on screen. Only lines that have a value are written. '' for null.
export function prefsBlock(prefs) {
  const p = checked(prefs)
  if (!p) return ''
  const sale = p.listing_type === 'sale'
  const usd = (n) => '$' + n.toLocaleString('en-US')
  const month = sale ? '' : ' a month'
  const lines = [BLOCK_HEAD, `Rent or buy: ${sale ? 'buy' : 'rent'}`]
  if (p.price_min !== null && p.price_max !== null) lines.push(`Price: ${usd(p.price_min)} to ${usd(p.price_max)}${month}`)
  else if (p.price_max !== null) lines.push(`Price: up to ${usd(p.price_max)}${month}`)
  else if (p.price_min !== null) lines.push(`Price: ${usd(p.price_min)}${month} or more`)
  const lo = p.beds_min, hi = p.beds_max
  if (lo !== null || hi !== null) {
    const beds = hi === null ? (lo === 0 ? 'studio or larger' : `${lo} or more`)
      : lo === null ? (hi === 0 ? 'studio' : `up to ${hi}`)
        : lo === hi ? (lo === 0 ? 'studio' : `exactly ${lo}`)
          : `${lo === 0 ? 'studio' : lo} to ${hi}`
    lines.push(`Bedrooms: ${beds}`)
  }
  if (p.baths_min !== null) lines.push(`Bathrooms: ${p.baths_min} or more`)
  if (p.neighborhoods.length) lines.push(`Neighborhoods: ${p.neighborhoods.map(h => h.name).join(', ')}`)
  if (p.move_in) lines.push(`Move-in date: on or before ${p.move_in}`)
  if (p.pets.length) lines.push(`Pets policy of the home: ${p.pets.map(v => PETS_POLICY[v]).join(' or ')}`)
  if (p.amenities.length) lines.push(`Must-haves: ${p.amenities.join(', ')}`)
  lines.push(BLOCK_HOW)
  return lines.join('\n')
}

// "Save this to your profile?": the next renter_profiles.search_state, from
// the one Browse wrote last (or null) and the card's search.
//   kept from the old state:  sort, view, and the two filters a card never
//                             carries (sqft_min, price_basis)
//   taken from the card:      every PREF filter key, and the neighborhoods
//   the drawn area:           kept, unless the card names neighborhoods; a
//                             search is neighborhoods OR a drawn area, so
//                             then it is cleared and replacedArea is true
// The state has the five keys Browse writes and no other.
// -> { state, replacedArea }   state is null when the card's search holds
//    nothing to save (the caller then writes nothing).
export function mergeIntoState(oldState, search) {
  const prefs = prefsFromSearch(search)
  if (!prefs) return { state: null, replacedArea: false }
  const old = isObject(oldState) ? oldState : {}
  const was = filtersForServer(normalizeFilters(isObject(old.filters) ? old.filters : null))
  const next = prefsToSearch(prefs)
  const filters = filtersForServer(normalizeFilters({
    ...next.filters,
    sqft_min: was.sqft_min ?? '',
    price_basis: was.price_basis === 'net' ? 'net' : 'gross',
  }))
  const ids = next.neighborhoods.map(h => h.id)
  const oldArea = isObject(old.area) && old.area.type === 'Polygon' ? old.area : null
  const replacedArea = Boolean(oldArea) && ids.length > 0
  return {
    state: {
      filters,
      sort: SORTS.some(s => s.id === old.sort) ? old.sort : DEFAULT_SORT,
      neighborhood_ids: ids,
      area: ids.length > 0 ? null : oldArea,
      view: old.view === 'map' ? 'map' : 'list',
    },
    replacedArea,
  }
}
