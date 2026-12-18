// The photos and floor plans of a half-finished Post listing form, kept on
// this device next to the typed draft (src/lib/listingDraft.js), so a poster
// who is waiting to be verified can get a whole listing ready and post it
// later without adding the pictures again.
//
// Where: this browser's IndexedDB (files do not belong in localStorage), one
// entry per signed-in person. Nothing here leaves the device: no upload, no
// database row. The pictures reach Cuna only when the person presses Post
// listing, through the same upload as always.
//
// What is kept: the picture files as they were after resizing, in their
// order (the first photo is the cover). Removed when the listing is posted,
// on "Start over", at sign-out, and when older than the typed draft may be.
//
// The store is passed in (get, set, del, keys, all returning promises), so
// the rules load in plain Node (tests/posting-draft-photos.test.mjs). Every
// touch is wrapped: private windows and blocked storage reject, and the form
// has to keep working without kept pictures.

import { DRAFT_MAX_AGE_DAYS } from './listingDraft.js'

export const PHOTO_DRAFT_PREFIX = 'photos.v1.'
export const PHOTO_DRAFT_MAX_FILES = 40
const DB_NAME = 'cuna-listing-drafts'
const STORE = 'files'

export function photoDraftKey(userId) {
  return PHOTO_DRAFT_PREFIX + userId
}

const isImage = (f) => Boolean(f) && typeof f === 'object' && typeof f.size === 'number' && f.size > 0 && /^image\//.test(String(f.type || ''))

// Only picture files, with a plain name. Anything else is left out.
function cleanFiles(list, max) {
  return (Array.isArray(list) ? list : []).filter(isImage).slice(0, max)
    .map(f => ({ name: String(f.name || 'photo').slice(0, 120), type: String(f.type), blob: f }))
}

function toFile(entry) {
  const blob = entry?.blob
  if (!isImage(blob)) return null
  const name = String(entry.name || 'photo').slice(0, 120)
  try { return typeof File === 'function' ? new File([blob], name, { type: blob.type }) : blob } catch { return blob }
}

const tooOld = (savedAt, now) => {
  const age = now - Number(savedAt)
  return !Number.isFinite(age) || age > DRAFT_MAX_AGE_DAYS * 86400000
}

// Keeps the pictures, or removes the entry when there are none.
// True when they are kept (or there was nothing to keep).
export async function savePhotoDraft(store, userId, { photos = [], plans = [] } = {}, now = Date.now()) {
  if (!store || !userId) return false
  try {
    const kept = { photos: cleanFiles(photos, PHOTO_DRAFT_MAX_FILES), plans: cleanFiles(plans, PHOTO_DRAFT_MAX_FILES) }
    if (kept.photos.length + kept.plans.length === 0) { await store.del(photoDraftKey(userId)); return true }
    await store.set(photoDraftKey(userId), { savedAt: now, ...kept })
    return true
  } catch { return false }
}

// This person's kept pictures as { photos: File[], plans: File[] }, or null:
// none, unreadable, or too old (an old entry is removed).
export async function loadPhotoDraft(store, userId, now = Date.now()) {
  if (!store || !userId) return null
  try {
    const entry = await store.get(photoDraftKey(userId))
    if (!entry) return null
    if (tooOld(entry.savedAt, now)) { await store.del(photoDraftKey(userId)); return null }
    const files = (list) => (Array.isArray(list) ? list : []).slice(0, PHOTO_DRAFT_MAX_FILES).map(toFile).filter(Boolean)
    const out = { photos: files(entry.photos), plans: files(entry.plans) }
    return out.photos.length + out.plans.length > 0 ? out : null
  } catch { return null }
}

export async function clearPhotoDraft(store, userId) {
  if (!store || !userId) return
  try { await store.del(photoDraftKey(userId)) } catch { /* nothing to clear */ }
}

// Sign-out: every kept picture in this browser goes, whoever it belonged to.
export async function clearAllPhotoDrafts(store) {
  if (!store) return
  try {
    const keys = await store.keys()
    for (const k of keys || []) if (String(k).startsWith(PHOTO_DRAFT_PREFIX)) await store.del(k)
  } catch { /* nothing to clear */ }
}

// Entries past their age go, whoever they belonged to (an account that was
// deleted, or one that never came back). Run when the form opens.
export async function prunePhotoDrafts(store, now = Date.now()) {
  if (!store) return
  try {
    const keys = await store.keys()
    for (const k of keys || []) {
      if (!String(k).startsWith(PHOTO_DRAFT_PREFIX)) continue
      const entry = await store.get(k)
      if (!entry || tooOld(entry.savedAt, now)) await store.del(k)
    }
  } catch { /* nothing to prune */ }
}

// The browser's store, or null where IndexedDB is missing. Each call opens
// the database, does one thing and closes it, so no handle is left open to
// block a later version.
export function browserPhotoStore() {
  let idb
  try { idb = typeof window !== 'undefined' ? window.indexedDB : null } catch { idb = null }
  if (!idb) return null
  const open = () => new Promise((resolve, reject) => {
    const req = idb.open(DB_NAME, 1)
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE) }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('could not open'))
    req.onblocked = () => reject(new Error('blocked'))
  })
  const run = async (mode, ask) => {
    const db = await open()
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode)
        const req = ask(tx.objectStore(STORE))
        tx.oncomplete = () => resolve(req.result)
        tx.onerror = () => reject(tx.error || new Error('failed'))
        tx.onabort = () => reject(tx.error || new Error('aborted'))
      })
    } finally { db.close() }
  }
  return {
    get: (key) => run('readonly', s => s.get(key)),
    set: (key, value) => run('readwrite', s => s.put(value, key)),
    del: (key) => run('readwrite', s => s.delete(key)),
    keys: () => run('readonly', s => s.getAllKeys()),
  }
}
