// The header's quick search: the rules, with no React and no network of
// their own, so they run under plain Node (tests/design-quick-search.test.mjs).
// The box and the sheet are src/components/shell/QuickSearch.jsx.
//
// It finds two things: a neighborhood by its name (src/lib/areaMatch.js, the
// one matcher) and a live Cuna by its address. It reads only: one public
// read of the listings table, the same kind building.js makes. It cannot
// find a building by name, because Cuna holds no building names.
import { findAreas } from './areaMatch.js'
import { priceText } from './listingTypes.js'
import { factsLine } from './listingChips.js'
import { PUBLIC_STATUSES } from './listingStatus.js'

// An address is looked up from the third letter, a quarter of a second
// after the last key. A neighborhood matches from the first letter.
export const QS_MIN_ADDRESS = 3
export const QS_DEBOUNCE_MS = 250
export const QS_MAX = { hoods: 5, cunas: 5 }
export const QS_COLUMNS = 'id, address, price, listing_type, property_type, bedrooms, bathrooms, sqft, neighborhood, city, status'

// Every word the quick search shows.
export const QS_COPY = {
  label: 'Search by address or neighborhood',
  placeholder: 'Address or neighborhood',
  title: 'Search',
  hoods: 'Neighborhoods',
  cunas: 'Cunas',
  browseAll: 'Browse all Cunas',
  allHoods: 'All neighborhoods',
  none: 'No neighborhood or address matches that.',
  failed: 'Search did not load. Try again.',
}

// What a person typed, made safe to sit between two % in an ilike filter:
// trimmed, runs of spaces made one, every * removed (PostgREST reads it as
// a wildcard), and \ % _ escaped so they match themselves. 60 characters
// of what was typed at most.
export function escapeLike(text) {
  return String(text ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\*/g, '')
    .slice(0, 60)
    .replace(/[\\%_]/g, '\\$&')
}

// Neighborhood rows for what was typed: starts-with first (findAreas).
export function hoodRows(list, text) {
  return findAreas(list, text, { limit: QS_MAX.hoods }).map(n => ({
    kind: 'hood', key: 'hood:' + n.slug, title: n.name, sub: n.borough || '', to: '/neighborhoods/' + n.slug,
  }))
}

// Cuna rows from the rows the read gave back. The price is priceText(), so
// a sale never says /mo.
export function cunaRows(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter(row => row && row.id && row.address)
    .slice(0, QS_MAX.cunas)
    .map(row => ({
      kind: 'cuna',
      key: 'cuna:' + row.id,
      title: row.address,
      sub: [priceText(row), factsLine(row), row.neighborhood || row.city].filter(Boolean).join(' · '),
      to: '/listing/' + row.id,
    }))
}

// The live Cunas whose address holds what was typed. Under three letters it
// reads nothing. It never throws: a read that failed says so.
export async function findCunasByAddress(client, text) {
  const typed = String(text ?? '').trim()
  if (typed.length < QS_MIN_ADDRESS) return { rows: [], failed: false }
  try {
    const { data, error } = await client
      .from('listings')
      .select(QS_COLUMNS)
      .in('status', PUBLIC_STATUSES)
      .ilike('address', '%' + escapeLike(typed) + '%')
      .limit(QS_MAX.cunas)
    if (error) return { rows: [], failed: true }
    return { rows: Array.isArray(data) ? data : [], failed: false }
  } catch {
    return { rows: [], failed: true }
  }
}

// The two rows the sheet shows before anything is typed. On a phone they
// are also the way to Browse and Neighborhoods, which the header has no
// room for.
export function shortcutRows() {
  return [
    { kind: 'link', key: 'link:browse', title: QS_COPY.browseAll, sub: '', to: '/feed' },
    { kind: 'link', key: 'link:hoods', title: QS_COPY.allHoods, sub: '', to: '/neighborhoods' },
  ]
}
