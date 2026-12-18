// Compare saved homes side by side (Saved, src/pages/SwipeHistory.jsx).
// Pure: no network, no React (tests/listings-renter-tools.test.mjs).
//
// The table is built only from the rows Saved already loaded and the card
// extras it already has (next open house). Facts about the HOME only:
// price, costs, size, pets policy, amenities, area, dates. Nothing about
// people (fair housing). A row that no chosen home has is left out.

import { isSale, priceText, money, monthlyCarrying, propertyTypeLabel } from './listingTypes.js'
import { hasConcession, netEffective } from './netEffective.js'
import { totalDueAtSigning } from './moveInCost.js'
import { daysOnCuna, locationLine } from './listingChips.js'
import { formatOpenHouse } from './nyTime.js'
import { petsPolicyLabel } from './petsPolicy.js'
import { statusLabel } from './listingStatus.js'

export const COMPARE_MAX = 3
export const COMPARE_MIN = 2
const NONE = 'Not listed'
// What a rent-only row says for a home for sale, and the reverse, so a
// sale is never told it has "No free months" and a rental never "Not
// listed" for monthly charges it cannot have.
export const RENT_ONLY = 'Rentals only'
export const SALE_ONLY = 'Sales only'

// Adds or removes one id. Never more than COMPARE_MAX: a fourth tap is
// ignored (the page says the limit).
export function toggleCompare(selected, id, max = COMPARE_MAX) {
  const list = Array.isArray(selected) ? selected : []
  if (list.includes(id)) return list.filter(x => x !== id)
  if (list.length >= max) return list
  return [...list, id]
}

function has(v) {
  return v !== null && v !== undefined && v !== ''
}

function num(v) {
  if (!has(v)) return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function availableText(value) {
  if (!has(value)) return ''
  const d = new Date(String(value).length === 10 ? value + 'T12:00:00Z' : value)
  if (Number.isNaN(d.getTime())) return ''
  if (d.getTime() <= Date.now()) return 'Now'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

// The cells for one home, by row key. '' means "nothing to show".
function cellsFor(l, extras = {}, now = Date.now()) {
  const sale = isSale(l)
  const beds = num(l.bedrooms)
  const baths = num(l.bathrooms)
  const sqft = num(l.sqft)
  const price = num(l.price)
  const days = daysOnCuna(l, now)
  const net = l.net_effective_price ?? netEffective(l.price, l.months_free, l.lease_term_months)
  const carrying = monthlyCarrying(l)
  const amenities = Array.isArray(l.amenities) ? l.amenities.filter(Boolean) : []
  const open = extras?.nextOpenHouse
  return {
    price: price !== null ? priceText(l) : '',
    type: sale ? ['For sale', propertyTypeLabel(l.property_type)].filter(Boolean).join(', ') : 'For rent',
    net: !sale && hasConcession(l) ? `${money(net)}/mo` : '',
    signing: !sale && price !== null ? money(totalDueAtSigning(l)) : '',
    carrying: sale && carrying !== null ? `${money(carrying)}/mo` : '',
    perSqft: sale && price !== null && sqft ? money(Math.round(price / sqft)) : '',
    beds: beds === null ? '' : beds === 0 ? 'Studio' : String(beds),
    baths: baths === null || baths <= 0 ? '' : String(baths),
    size: sqft ? `${sqft.toLocaleString('en-US')} sqft` : '',
    area: locationLine(l),
    available: !sale ? availableText(l.available_date) : '',
    pets: petsPolicyLabel(l.pets_policy) || '',
    amenities: amenities.join(', '),
    openHouse: open?.starts_at && open?.ends_at ? formatOpenHouse(open.starts_at, open.ends_at) : '',
    days: days === null ? '' : days === 0 ? 'Listed today' : days === 1 ? '1 day' : `${days} days`,
    status: l.status && l.status !== 'active' ? statusLabel(l.status) || '' : '',
  }
}

// Row order and labels. `noneText` is what an empty cell says when another
// home in the table has the fact. `only` marks a row that is about one kind
// of home: the other kind's cell says RENT_ONLY or SALE_ONLY instead.
export const COMPARE_ROWS = [
  { key: 'price', label: 'Price' },
  { key: 'type', label: 'Type' },
  { key: 'status', label: 'Status', noneText: 'Active' },
  { key: 'net', label: 'Net effective rent', noneText: 'No free months', only: 'rent' },
  { key: 'signing', label: 'Total due at signing', only: 'rent' },
  { key: 'carrying', label: 'Monthly charges and taxes', only: 'sale' },
  { key: 'perSqft', label: 'Price per sqft', only: 'sale' },
  { key: 'beds', label: 'Bedrooms' },
  { key: 'baths', label: 'Bathrooms' },
  { key: 'size', label: 'Size' },
  { key: 'area', label: 'Area' },
  { key: 'available', label: 'Available', only: 'rent' },
  { key: 'pets', label: 'Pets' },
  { key: 'amenities', label: 'Amenities', noneText: 'None listed' },
  { key: 'openHouse', label: 'Next open house', noneText: 'None scheduled' },
  { key: 'days', label: 'On Cuna' },
]

// [{ key, label, values: [one string per home] }], in the order of
// `listings`. `extrasById` is the page's useListingExtras() result.
export function compareRows(listings, extrasById = {}, { now = Date.now() } = {}) {
  const homes = (listings || []).filter(Boolean)
  if (homes.length === 0) return []
  const cells = homes.map(l => cellsFor(l, extrasById?.[l.id] || {}, now))
  const kinds = homes.map(l => (isSale(l) ? 'sale' : 'rent'))
  return COMPARE_ROWS
    .map(row => {
      const raw = cells.map(c => c[row.key] || '')
      if (raw.every(v => !v)) return null
      const other = (i) => row.only && kinds[i] !== row.only
      return { key: row.key, label: row.label, values: raw.map((v, i) => v || (other(i) ? (row.only === 'rent' ? RENT_ONLY : SALE_ONLY) : row.noneText || NONE)) }
    })
    .filter(Boolean)
}
