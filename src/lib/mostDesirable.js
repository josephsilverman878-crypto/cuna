// "Most desirable" on the front page (src/components/landing/MostDesirable.jsx):
// which Cunas are shown. Pure, no React, no database, so it runs under plain
// Node and is tested as a table (tests/landing-home.test.mjs).
//
// The rule: live Cunas only (status 'active', a real id, a price above
// zero), of ONE kind (rentals unless told otherwise, because a monthly rent
// and an asking price are not the same kind of figure and cannot be ranked
// together), highest price first, four at most. Two Cunas at the same price
// keep the order they came in. The same Cuna twice is shown once. The rows
// handed in are never changed.

export const MOST_DESIRABLE_MAX = 4

const priceOf = (l) => {
  // A price may arrive as a number or as digits in a string. Anything else is no price.
  if (typeof l.price === 'number') return l.price
  if (typeof l.price === 'string' && l.price.trim() !== '') return Number(l.price)
  return NaN
}

// rows: whatever a read answered (a list, null, undefined).
// options.max: how many at most (default 4; anything that is not a whole number above zero means 4).
// options.type: 'rent' (default) or 'sale'; null keeps both kinds.
export function pickMostDesirable(rows, options = {}) {
  if (!Array.isArray(rows)) return []
  const max = Number.isInteger(options.max) && options.max > 0 ? options.max : MOST_DESIRABLE_MAX
  const type = options.type === undefined ? 'rent' : options.type
  const seen = new Set()
  const live = []
  for (const l of rows) {
    if (!l || typeof l !== 'object' || !l.id || l.status !== 'active') continue
    const price = priceOf(l)
    if (!Number.isFinite(price) || price <= 0) continue
    if (type && (l.listing_type === 'sale' ? 'sale' : 'rent') !== type) continue
    if (seen.has(l.id)) continue
    seen.add(l.id)
    live.push({ l, price, at: live.length })
  }
  // The position breaks a tie, so the answer does not depend on the engine's sort.
  live.sort((a, b) => b.price - a.price || a.at - b.at)
  return live.slice(0, max).map(x => x.l)
}
