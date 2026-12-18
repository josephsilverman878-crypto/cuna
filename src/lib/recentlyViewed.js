// "Recently viewed": the last homes a person opened on this device, newest
// first. Listing ids only, in localStorage, one entry per person (the same
// pattern as src/lib/firsts.js). Nothing is sent to Cuna's server; the
// Saved page reads the homes themselves with the listing read it already
// uses, so a home that is no longer live simply does not come back.
//
// A visitor who is signed out gets a list too, under its own key, kept in
// sessionStorage: it lasts only as long as that tab. When they sign in in
// the same tab, the visitor list is folded into their own once and then
// cleared. A visitor list never outlives the tab, so on a shared browser
// the next person to sign in does not inherit someone else's browsing.
//
// If storage is blocked (private mode) nothing is remembered, without error.

export const RECENT_MAX = 12
const PREFIX = 'cuna_recent_'
const VISITOR = 'visitor'

function defaultStorage() {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}
function defaultSession() {
  try { return typeof sessionStorage === 'undefined' ? null : sessionStorage } catch { return null }
}
// Where a list lives: a signed-in person's in localStorage, a visitor's in
// sessionStorage. A caller (a test) that passes one storage gets it for both.
function storeFor(userId, given) {
  if (given !== undefined) return given
  return userId ? defaultStorage() : defaultSession()
}

function keyFor(userId) {
  return PREFIX + (userId ? String(userId) : VISITOR)
}

function cleanId(id) {
  const s = String(id ?? '').trim()
  // Listing ids are uuids or plain numbers; anything else is not remembered.
  return /^[A-Za-z0-9-]{1,64}$/.test(s) ? s : ''
}

function read(storage, key) {
  try {
    const parsed = JSON.parse(storage.getItem(key) || '[]')
    return Array.isArray(parsed) ? parsed.map(cleanId).filter(Boolean) : []
  } catch { return [] }
}

function write(storage, key, ids) {
  try { storage.setItem(key, JSON.stringify(ids.slice(0, RECENT_MAX))) } catch { /* storage full or blocked */ }
}

// Newest first, no repeats, at most RECENT_MAX.
export function mergeRecent(first, second) {
  const out = []
  for (const id of [...(first || []), ...(second || [])]) {
    const c = cleanId(id)
    if (c && !out.includes(c)) out.push(c)
    if (out.length >= RECENT_MAX) break
  }
  return out
}

// Called when a listing page opens. Moves the id to the front.
export function recordView(userId, listingId, given) {
  const storage = storeFor(userId, given)
  const id = cleanId(listingId)
  if (!storage || !id) return []
  const key = keyFor(userId)
  const next = mergeRecent([id], read(storage, key))
  write(storage, key, next)
  return next
}

// The person's ids, newest first. A signed-in person's list first takes in
// whatever this tab viewed while signed out, and that visitor list is
// cleared.
export function recentIds(userId, given) {
  const storage = storeFor(userId, given)
  if (!storage) return []
  const own = read(storage, keyFor(userId))
  if (!userId) return own
  const visitorStore = storeFor(null, given)
  const visitor = visitorStore ? read(visitorStore, keyFor(null)) : []
  if (visitor.length === 0) return own
  const merged = mergeRecent(visitor, own)
  write(storage, keyFor(userId), merged)
  try { visitorStore.removeItem(keyFor(null)) } catch { /* ignore */ }
  return merged
}

// Takes one home off the list (the person tapped "Remove" on it).
export function forgetView(userId, listingId, given) {
  const storage = storeFor(userId, given)
  if (!storage) return []
  const id = cleanId(listingId)
  const next = read(storage, keyFor(userId)).filter(x => x !== id)
  write(storage, keyFor(userId), next)
  return next
}

export function clearRecent(userId, given) {
  const storage = storeFor(userId, given)
  if (!storage) return
  try { storage.removeItem(keyFor(userId)) } catch { /* ignore */ }
}
