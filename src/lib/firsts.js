// "Firsts": the first saved home, the first tour request, the first listing
// posted. Each gets one small celebration (src/components/ui/Celebration.jsx)
// and then never again for that person on this device.
//
//   if (markFirst(user.id, 'first_save')) setParty(true)
//
// Kept in localStorage under the person's id, so two people sharing a
// browser each get their own. Nothing is sent anywhere. If storage is
// blocked (private mode) there is simply no celebration.

export const FIRST_KEYS = ['first_save', 'first_tour', 'first_listing']
const PREFIX = 'cuna_firsts_'

function defaultStorage() {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

function read(storage, userId) {
  try {
    const parsed = JSON.parse(storage.getItem(PREFIX + userId) || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch { return {} }
}

// True if this person has already had this first.
export function hasFirst(userId, key, storage = defaultStorage()) {
  if (!userId || !FIRST_KEYS.includes(key) || !storage) return false
  return Boolean(read(storage, userId)[key])
}

// Records the first and returns true ONLY the first time it is called for
// this person and key. Returns false for no user, an unknown key, or when
// nothing can be stored (so a celebration can never repeat on every press).
export function markFirst(userId, key, storage = defaultStorage()) {
  if (!userId || !FIRST_KEYS.includes(key) || !storage) return false
  const seen = read(storage, userId)
  if (seen[key]) return false
  try {
    storage.setItem(PREFIX + userId, JSON.stringify({ ...seen, [key]: new Date().toISOString() }))
  } catch { return false }
  return true
}
