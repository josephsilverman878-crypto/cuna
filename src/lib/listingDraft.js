// A half-filled Post listing form survives a closed tab. The typed fields are
// kept in this browser's localStorage, one draft per signed-in person, until
// the listing is posted, the person presses "Start over", or they sign out.
//
// What is kept: the form's own text and tick fields, nothing else. Never
// photos or floor plans (files do not belong in localStorage), never the fair
// housing tick (it is a promise about the listing as posted, made again each
// time), never anything about the account.
//
// Pure: storage is passed in, so this loads in plain Node
// (tests/posting-draft.test.mjs). Every storage touch is wrapped: Safari
// private mode and blocked-storage settings throw, and the form has to keep
// working without a draft.

export const DRAFT_PREFIX = 'cuna.listingDraft.v1.'
export const DRAFT_MAX_AGE_DAYS = 30
const MAX_TEXT = 6000
const MAX_FEES = 20

export function draftKey(userId) {
  return DRAFT_PREFIX + userId
}

// Only the fields the empty form has, with the type the empty form gives them.
export function cleanDraft(form, empty) {
  const out = {}
  for (const key of Object.keys(empty)) {
    const blank = empty[key], v = form?.[key]
    if (Array.isArray(blank)) {
      out[key] = (Array.isArray(v) ? v : []).slice(0, MAX_FEES).map(f => ({
        description: String(f?.description ?? '').slice(0, 200),
        amount: String(f?.amount ?? '').slice(0, 12),
      }))
    } else if (typeof blank === 'boolean') {
      out[key] = v === true
    } else {
      out[key] = typeof v === 'string' ? v.slice(0, MAX_TEXT) : (typeof v === 'number' ? String(v) : blank)
    }
  }
  return out
}

// Has the person typed anything? (Compared with the empty form.)
export function isDirty(form, empty) {
  return JSON.stringify(cleanDraft(form, empty)) !== JSON.stringify(cleanDraft(empty, empty))
}

// Keeps the draft, or removes it when the form is back to empty.
export function saveDraft(storage, userId, form, empty, now = Date.now()) {
  if (!storage || !userId) return false
  try {
    if (!isDirty(form, empty)) { storage.removeItem(draftKey(userId)); return false }
    storage.setItem(draftKey(userId), JSON.stringify({ savedAt: now, form: cleanDraft(form, empty) }))
    return true
  } catch { return false }
}

// This person's draft as a full form, or null: none, unreadable, empty, or
// older than DRAFT_MAX_AGE_DAYS (an old one is removed).
export function loadDraft(storage, userId, empty, now = Date.now()) {
  if (!storage || !userId) return null
  try {
    const raw = storage.getItem(draftKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    const age = now - Number(parsed?.savedAt)
    if (!parsed?.form || !Number.isFinite(age) || age > DRAFT_MAX_AGE_DAYS * 86400000) { storage.removeItem(draftKey(userId)); return null }
    const form = cleanDraft(parsed.form, empty)
    return isDirty(form, empty) ? form : null
  } catch { return null }
}

// Is there a draft for this person, and which home is it? For the dashboard,
// which does not have the form's empty shape: { address, savedAt } or null.
// It never removes anything; the form does that when it opens.
export function draftSummary(storage, userId, now = Date.now()) {
  if (!storage || !userId) return null
  try {
    const parsed = JSON.parse(storage.getItem(draftKey(userId)) || 'null')
    const age = now - Number(parsed?.savedAt)
    if (!parsed?.form || typeof parsed.form !== 'object' || !Number.isFinite(age) || age > DRAFT_MAX_AGE_DAYS * 86400000) return null
    const address = typeof parsed.form.address === 'string' ? parsed.form.address.trim().slice(0, 120) : ''
    return { address, savedAt: Number(parsed.savedAt) }
  } catch { return null }
}

export function clearDraft(storage, userId) {
  if (!storage || !userId) return
  try { storage.removeItem(draftKey(userId)) } catch { /* nothing to clear */ }
}

// Sign-out: every listing draft in this browser goes, whoever it belonged to.
export function clearAllDrafts(storage) {
  if (!storage) return
  try {
    const keys = []
    for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(DRAFT_PREFIX)) keys.push(k) }
    keys.forEach(k => storage.removeItem(k))
  } catch { /* nothing to clear */ }
}

// The browser's storage, or null where it is blocked.
export function browserStorage() {
  try { return typeof window !== 'undefined' ? window.localStorage : null } catch { return null }
}
