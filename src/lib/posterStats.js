// Pure helpers for the poster's dashboard (src/pages/PosterDashboard.jsx and
// src/components/ListingStats.jsx). Nothing here reads or writes anything,
// so it loads in Node (tests/listings-poster-stats.test.mjs).

const formatMoney = (n) => '$' + Math.round(n).toLocaleString('en-US')

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`

// Tour requests and questions on one listing, counted apart. inquiries.kind
// is 'tour' (the default) or 'question' (34-saved-alerts.sql); a row with no
// kind is a tour, as in the database. -> { tours, questions, total }
export function leadKindCounts(leads, listingId) {
  let tours = 0, questions = 0
  for (const l of leads || []) {
    if (listingId !== undefined && l?.listing_id !== listingId) continue
    if (l?.kind === 'question') questions++
    else tours++
  }
  return { tours, questions, total: tours + questions }
}

// "2 tour requests · 1 question", "1 question", "0 leads".
export function leadKindLine({ tours = 0, questions = 0 } = {}) {
  const parts = []
  if (tours) parts.push(plural(tours, 'tour request'))
  if (questions) parts.push(plural(questions, 'question'))
  return parts.length ? parts.join(' · ') : '0 leads'
}

// Days since the listing went live (listed_at restarts when a home is
// listed again; created_at for an older row). null when unknown.
export function daysLive(listing, now = new Date()) {
  const raw = listing?.listed_at || listing?.created_at
  const t = raw ? new Date(raw).getTime() : NaN
  if (!Number.isFinite(t)) return null
  return Math.max(0, Math.floor((now.getTime() - t) / 86400000))
}

// ---------------------------------------------------------------- market context
// A sale listing next to the NYC Department of Finance recorded sales that
// /api/market already returns (12 months, by DOF neighborhood, 10+ sales per
// bucket). Only when exactly one DOF neighborhood in the same borough has the
// listing's neighborhood name and the same kind of home: a guess is worse
// than nothing. Rentals get nothing here: there is no public rent record,
// and a median of Cuna's own few listings would say very little.

const BOROUGH_DIGIT = { manhattan: '1', 'new york': '1', bronx: '2', 'the bronx': '2', brooklyn: '3', queens: '4', 'staten island': '5' }
export const boroughDigitOf = (city) => BOROUGH_DIGIT[String(city || '').trim().toLowerCase()] || ''
export const DOF_GROUP_FOR = { condo: 'condos', coop: 'coops', house: 'houses', townhouse: 'houses', multi_family: 'houses' }
const GROUP_WORDS = { condos: 'condo', coops: 'co-op', houses: '1 to 3 family house' }

// "UPPER WEST SIDE (59-79)" and "Upper West Side" are the same words; the
// numbers in brackets are kept apart so two DOF areas never both match.
export function sameNeighborhoodName(dofName, cunaName) {
  const norm = s => String(s || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()
  const a = norm(dofName), b = norm(cunaName)
  return Boolean(a) && a === b
}

// listing: { listing_type, property_type, price, neighborhood, city }.
// market: the JSON of /api/market (rows: [{ borough, neighborhood, group, n, median }]).
// -> null, or { median, n, pct, headline, compare, note }
export function saleMarketContext(listing, market) {
  if (!listing || listing.listing_type !== 'sale') return null
  const price = Number(listing.price)
  if (!Number.isFinite(price) || price <= 0) return null
  const group = DOF_GROUP_FOR[listing.property_type]
  const borough = boroughDigitOf(listing.city)
  if (!group || !borough || !listing.neighborhood) return null
  const rows = Array.isArray(market?.rows) ? market.rows : []
  const hits = rows.filter(r => String(r?.borough) === borough && r?.group === group && sameNeighborhoodName(r?.neighborhood, listing.neighborhood))
  if (hits.length !== 1) return null
  const { median, n } = hits[0]
  if (!Number.isFinite(median) || median <= 0 || !Number.isFinite(n) || n < 10) return null
  const pct = Math.round(((price - median) / median) * 100)
  const compare = Math.abs(pct) < 3
    ? 'Your asking price is close to that median.'
    : `Your asking price is ${Math.abs(pct)}% ${pct > 0 ? 'above' : 'below'} that median.`
  return {
    median, n, pct,
    headline: `Recorded ${GROUP_WORDS[group]} sales in ${listing.neighborhood}, last 12 months: median ${formatMoney(median)} across ${n} sales.`,
    compare,
    note: 'From NYC Department of Finance records. A median for the whole area, so size and condition are not counted.',
  }
}
