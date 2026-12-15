// The facts a listing card shows, worked out in one place: the small chips
// (New, Open house, Price drop, No broker fee, Verified, pets, days on Cuna),
// the "2 bed · 1 bath · 850 sqft" line, and the nearest subway lines.
// Pure: no network, no React, so it runs in plain Node (tests/listings-card.test.mjs).
//
// Chips are facts about the HOME only. Nothing here may describe, rank or
// hint at the people who might live in it (fair housing).

import { isSale, propertyTypeLabel } from './listingTypes.js'
import { openHouseDayTag } from './nyTime.js'

const DAY_MS = 86400000

export const NEW_DAYS = 7          // "New" for the first week
export const PRICE_DROP_DAYS = 30  // a drop is news for a month
export const CHIP_ORDER = ['new', 'open_house', 'price_drop', 'no_fee', 'verified', 'pets', 'days']
export const MAX_CHIPS = { full: 5, compact: 3 }

function time(value) {
  if (value === null || value === undefined || value === '') return null
  const t = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : new Date(value).getTime()
  return Number.isFinite(t) ? t : null
}

// The day the listing went up. listed_at restarts when a home is listed
// again, the same clock the listing page's "days on market" uses;
// created_at is the fallback for rows read without it.
export function listedAt(listing) {
  return time(listing?.listed_at) ?? time(listing?.created_at)
}

// Whole days since it was listed (0 on the first day), or null when the
// row carries no date.
export function daysOnCuna(listing, now = Date.now()) {
  const t = listedAt(listing)
  if (t === null) return null
  return Math.max(0, Math.floor((time(now) - t) / DAY_MS))
}

export function isNew(listing, now = Date.now()) {
  const days = daysOnCuna(listing, now)
  return days !== null && days < NEW_DAYS
}

// A recent price cut, from the latest price change ({ amount, percent, date },
// the shape get_listing_public() returns as last_price_change). Null for a
// rise, an old change or a missing date.
export function priceDrop(change, now = Date.now()) {
  if (!change) return null
  const amount = Number(change.amount)
  const when = time(change.date)
  if (!Number.isFinite(amount) || amount >= 0 || when === null) return null
  if (time(now) - when > PRICE_DROP_DAYS * DAY_MS) return null
  const percent = change.percent === null || change.percent === undefined ? null : Math.abs(Number(change.percent))
  return { amount: Math.abs(amount), percent: Number.isFinite(percent) ? percent : null, date: change.date }
}

const PETS_CHIP = { allowed: 'Pets allowed', cats_only: 'Cats only', none: 'No pets' }

// The chips for one card, in a fixed order, cut to `max`.
// extras: { nextOpenHouse, priceChange, verified } (all optional).
// Returns [{ key, label, tone }]; tone is a ui/Badge tone.
export function listingChips(listing, extras = {}, { max = MAX_CHIPS.full, now = Date.now() } = {}) {
  if (!listing) return []
  const found = {}
  const days = daysOnCuna(listing, now)

  if (isNew(listing, now)) found.new = { label: 'New', tone: 'brand' }

  const openHouse = extras?.nextOpenHouse ?? listing.next_open_house
  if (openHouse?.starts_at && (time(openHouse.ends_at) ?? time(openHouse.starts_at)) > time(now)) {
    const tag = openHouseDayTag(openHouse.starts_at)
    if (tag) found.open_house = { label: tag, tone: 'warning' }
  }

  const drop = priceDrop(extras?.priceChange ?? listing.last_price_change, now)
  if (drop) found.price_drop = { label: `Price drop $${drop.amount.toLocaleString('en-US')}`, tone: 'success' }

  // FARE Act: a renter never pays the broker's fee on a Cuna rental. There
  // is no field for one, so this is true of every rental here.
  if (!isSale(listing)) found.no_fee = { label: 'No broker fee', tone: 'neutral' }

  // Only what the database said (listings_verified()). Never worked out here.
  if (extras?.verified === true) found.verified = { label: 'Verified', tone: 'success' }

  if (PETS_CHIP[listing.pets_policy]) found.pets = { label: PETS_CHIP[listing.pets_policy], tone: 'neutral' }

  if (days !== null && !found.new) found.days = { label: `${days} days on Cuna`, tone: 'neutral' }

  // Verified is never the chip that gets cut: on a small card it takes one
  // of the places and the others fill the rest, in the usual order.
  const limit = Math.max(0, max)
  const all = CHIP_ORDER.filter(key => found[key])
  let keep = all.slice(0, limit)
  if (limit > 0 && found.verified && !keep.includes('verified')) {
    const rest = all.filter(key => key !== 'verified').slice(0, limit - 1)
    keep = all.filter(key => key === 'verified' || rest.includes(key))
  }
  return keep.map(key => ({ key, ...found[key] }))
}

// "Studio · 1 bath · 480 sqft", "2 bed · 1.5 bath", "Condo · 3 bed · 2 bath"
export function factsLine(listing) {
  if (!listing) return ''
  const parts = []
  if (isSale(listing) && propertyTypeLabel(listing.property_type)) parts.push(propertyTypeLabel(listing.property_type))
  const has = (v) => v !== null && v !== undefined && v !== ''
  const beds = Number(listing.bedrooms)
  if (has(listing.bedrooms) && Number.isFinite(beds)) parts.push(beds === 0 ? 'Studio' : `${beds} bed`)
  const baths = Number(listing.bathrooms)
  if (has(listing.bathrooms) && Number.isFinite(baths) && baths > 0) parts.push(`${baths} bath`)
  const sqft = Number(listing.sqft)
  if (Number.isFinite(sqft) && sqft > 0) parts.push(`${sqft.toLocaleString('en-US')} sqft`)
  return parts.join(' · ')
}

// "Astoria, Queens" / "Astoria" / "New York, NY"
export function locationLine(listing) {
  if (!listing) return ''
  const hood = (listing.neighborhood || '').trim()
  const city = (listing.city || '').trim()
  if (hood && city && hood.toLowerCase() !== city.toLowerCase()) return `${hood}, ${city}`
  if (hood) return hood
  return [city, (listing.state || '').trim()].filter(Boolean).join(', ')
}

// The photos a card can show: the photos array when there is one, else the
// single photo older chat cards carry. Web links only, no blanks, no repeats.
export function cardPhotos(listing, max = 30) {
  const list = Array.isArray(listing?.photos) && listing.photos.length ? listing.photos : [listing?.photo]
  const out = []
  for (const raw of list) {
    let url = typeof raw === 'string' ? raw.trim() : ''
    // Bulk upload accepts http links. They are asked for over https (a
    // secure page would not show them otherwise) instead of being dropped.
    if (/^http:\/\//i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)[:\/]/i.test(url)) url = 'https://' + url.slice(7)
    if (!/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:\/])/i.test(url)) continue
    if (!out.includes(url)) out.push(url)
    if (out.length >= max) break
  }
  return out
}

// Subway lines from the nearest stations, nearest first, no repeats.
// stations: [{ routes: ['N', 'W'], distance_m }]
export function pickRoutes(stations, max = 5) {
  const out = []
  const sorted = [...(stations || [])].sort((a, b) => (Number(a?.distance_m) || 0) - (Number(b?.distance_m) || 0))
  for (const s of sorted) {
    for (const r of s?.routes || []) {
      const route = String(r || '').trim()
      if (route && !out.includes(route)) out.push(route)
      if (out.length >= max) return out
    }
  }
  return out
}
