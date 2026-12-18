// The neighborhoods picker in Profile -> Search preferences. Pure
// (tests/listings-renter-tools.test.mjs).
//
// It writes renter_profiles.neighborhoods exactly as the old comma box did:
// a text[] of neighborhood NAMES. Browse turns those names into ids with
// idsForNames() in src/lib/areas.js, matching the name case-insensitively,
// so picking from Cuna's own list means every name now matches. A name
// typed in the old box that is not on the list is kept (nothing the person
// wrote is thrown away) and the picker says Browse cannot use it.

export const MAX_HOODS = 25

const key = (s) => String(s || '').trim().toLowerCase()

export function hasName(names, name) {
  const k = key(name)
  return Boolean(k) && (names || []).some(n => key(n) === k)
}

export function addName(names, name, max = MAX_HOODS) {
  const list = (names || []).filter(n => key(n))
  const clean = String(name || '').trim()
  if (!clean || hasName(list, clean) || list.length >= max) return list
  return [...list, clean]
}

export function removeName(names, name) {
  const k = key(name)
  return (names || []).filter(n => key(n) && key(n) !== k)
}

// Up to `limit` neighborhoods whose name contains the query, not already
// chosen. Names that START with the query come first, then A to Z.
export function matchHoods(list, query, chosen = [], limit = 8) {
  const q = key(query)
  if (!q) return []
  const picked = new Set((chosen || []).map(key))
  return (list || [])
    .filter(n => n?.name && key(n.name).includes(q) && !picked.has(key(n.name)))
    .sort((a, b) => {
      const sa = key(a.name).startsWith(q) ? 0 : 1
      const sb = key(b.name).startsWith(q) ? 0 : 1
      return sa - sb || a.name.localeCompare(b.name)
    })
    .slice(0, limit)
}

// The chosen names that are not on Cuna's list (only possible from the old
// free-text box). Empty when the list itself could not be read.
export function unknownNames(list, names) {
  if (!Array.isArray(list) || list.length === 0) return []
  const known = new Set(list.map(n => key(n?.name)))
  return (names || []).filter(n => key(n) && !known.has(key(n)))
}

// The saved array, cleaned: trimmed, no blanks, no repeats.
export function cleanNames(names) {
  return (names || []).reduce((out, n) => addName(out, n, Infinity), [])
}
