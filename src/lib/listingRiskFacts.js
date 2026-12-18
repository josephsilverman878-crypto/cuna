// The facts assessListing() (src/lib/listingRisk.js) needs that only the
// database has: similar live prices, live listings that may share this
// address, the poster's own listings, and whether 68-no-fake-listings.sql is
// applied. The Supabase client is handed in, so the pages keep their own
// reads and writes to themselves and tests can hand in a fake.
//
// Every read here is one a poster may already make (public live listings,
// their own rows). A read that fails leaves that fact out: the check judges
// what it could find, and the database trigger in 68 judges again anyway.

import { addressKey } from './listingRisk.js'
import { cardUrl } from './photoSizes.js'
import { hashUrl } from './photoHash.js'

const LIVE = ['active', 'in_contract']

// Is 68 applied? Asked once per page load. Any failure means "no": the page
// then behaves as before 68 (the database's own trigger, if it is there
// after all, still holds or refuses).
let ready = null
export function riskSqlReady(client) {
  if (!ready) {
    ready = Promise.resolve()
      .then(() => client.rpc('listing_risk_version'))
      .then(({ data, error }) => !error && Number(data) >= 68)
      .catch(() => false)
  }
  return ready
}
export function resetRiskSqlReady() { ready = null }

// The house number and the first street word: enough to find every spelling
// of one address without reading the whole table.
export function addressProbe(address) {
  const m = String(address || '').trim().match(/^([0-9][0-9a-z-]*)\s+([a-z0-9]+)/i)
  if (!m) return ''
  return `${m[1]} %`.replace(/[\\_]/g, '\\$&')
}

async function safe(fn, fallback) {
  try { return await fn() } catch { return fallback }
}

// -> { comparables, live, own, known }
//   listingId   the listing being edited (left out of every list), or null
//   hashKnown   also hash the cover photo of the poster's other listings
//               (only when 68 is not applied: with it, the database compares)
export async function loadRiskFacts(client, { posterId, listingId = null, form = {}, neighborhoodName = '', hashKnown = false }) {
  const notThis = (rows) => (rows || []).filter(r => r && r.id !== listingId)

  const comparables = safe(async () => {
    if (!neighborhoodName || form.bedrooms === '' || form.bedrooms == null) return []
    const { data, error } = await client.from('listings').select('id, price')
      .in('status', LIVE).eq('listing_type', form.listing_type === 'sale' ? 'sale' : 'rent')
      .eq('bedrooms', Number(form.bedrooms)).eq('neighborhood', neighborhoodName).limit(200)
    if (error) return []
    return notThis(data).map(r => Number(r.price))
  }, [])

  const live = safe(async () => {
    const probe = addressProbe(form.address)
    if (!probe) return []
    const { data, error } = await client.from('listings').select('id, poster_id, address')
      .in('status', LIVE).ilike('address', probe).limit(100)
    if (error) return []
    return notThis(data)
  }, [])

  const own = safe(async () => {
    if (!posterId) return null
    const { data, error } = await client.from('listings').select('id, address, created_at, photos')
      .eq('poster_id', posterId).order('created_at', { ascending: false }).limit(300)
    if (error) return null
    return notThis(data)
  }, null)

  const [c, l, o] = await Promise.all([comparables, live, own])

  // Without 68 there is nowhere to keep hashes, so the only photos to compare
  // with are the poster's own: the cover of up to 12 of their other listings
  // at another address.
  let known = []
  if (hashKnown && o && o.length) {
    const key = addressKey(form.address)
    const picks = o.filter(r => (r.photos || []).length && addressKey(r.address) !== key).slice(0, 12)
    const hashes = await Promise.all(picks.map(r => hashUrl(cardUrl(r.photos[0]))))
    known = picks.map((r, i) => ({ listingId: r.id, address: r.address, hash: hashes[i] })).filter(k => k.hash)
  }
  return { comparables: c, live: l, own: o, known }
}

// With 68: keep this listing's photo hashes. The database compares them with
// every other listing's and raises an admin flag on a match. Nothing else is
// written, and a failure changes nothing for the poster.
// hashes: [{ index, bigint }] (bigint as text, from hashToBigintText).
export async function storePhotoHashes(client, listingId, hashes) {
  const rows = (hashes || []).filter(h => h && h.bigint).map(h => ({ listing_id: listingId, photo_index: h.index, hash: h.bigint }))
  if (!rows.length) return { stored: 0 }
  const { error } = await safe(() => client.from('listing_photo_hashes').insert(rows), { error: true })
  return { stored: error ? 0 : rows.length }
}

// With 68: is this listing waiting for an admin? -> { held, reasons } or null
// (null: 68 not applied, or the question could not be asked).
export async function listingReview(client, listingId) {
  const { data, error } = await safe(() => client.rpc('my_listing_review', { p_listing_id: listingId }), { error: true })
  if (error || !data) return null
  const row = Array.isArray(data) ? data[0] : data
  return row ? { held: Boolean(row.held), reasons: row.reasons || [] } : null
}
