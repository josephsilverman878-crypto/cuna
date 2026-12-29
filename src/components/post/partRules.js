// The pure half of the "closed parts" layout of Post your Cuna and Edit Cuna:
// the four parts, the one line each shows while it is closed, what each still
// needs, the "Still to do" list and the card the summary shows.
//
// No rule is written here. What a part still needs comes from fieldErrors()
// (formHelpers.js), which mirrors the gates in each page's handleSubmit and
// in src/lib/listingQuality.js. This file only says which part a problem
// belongs to and gives it a short name. Nothing here reads, writes or decides
// whether a Cuna may be posted. Loads in Node (tests/posting-parts.test.mjs).

import { AMENITIES, totalDueAtSigning } from './formHelpers.js'
import { leaseTerms, listingColumns } from './listingColumns.js'
import { MIN_PHOTOS } from '../../lib/listingQuality.js'
import { priceText, propertyTypeLabel } from '../../lib/listingTypes.js'
import { petsPolicyLabel } from '../../lib/petsPolicy.js'

// The four parts, in order. `tab` is the old tab number validateListing()
// and the listing checkup still hand back (4 is the fair housing block under
// the parts, which is not a part).
export const PART_IDS = ['details', 'costs', 'amenities', 'photos']

export function partList(isSale) {
  return [
    { id: 'details', tab: 0, label: 'The Cuna' },
    { id: 'costs', tab: 1, label: isSale ? 'Sale details' : 'Fees and lease' },
    { id: 'amenities', tab: 2, label: 'Pets and amenities' },
    { id: 'photos', tab: 3, label: 'Photos and media' },
  ]
}

// Where "open tab n" leads: a part, or 'review' (the block under the parts).
export function partForTab(tab) {
  return PART_IDS[tab] || (tab === 4 ? 'review' : PART_IDS[0])
}

// The keys of fieldErrors() that belong to each part.
export const PART_FIELDS = {
  details: ['address', 'city', 'state', 'price', 'bedrooms', 'bathrooms'],
  costs: ['security_deposit', 'application_fee', 'move_in_fee', 'other_fees', 'lease_term_months', 'months_free'],
  amenities: ['pets_policy'],
  photos: ['photos'],
}

// The fields "Fill from notes" can fill, by part (for the mark on a closed part).
export const FILLED_IN = {
  details: ['listing_type', 'property_type', 'address', 'city', 'zip_code', 'price', 'bedrooms', 'bathrooms', 'sqft', 'available_date'],
  costs: ['security_deposit', 'application_fee', 'move_in_fee', 'other_fees', 'lease_term_months', 'months_free', 'common_charges', 'maintenance', 'monthly_taxes', 'tax_deductible_pct', 'financing_allowed_pct'],
  amenities: ['pets_policy', 'doorman', 'elevator', 'gym', 'laundry', 'dishwasher', 'hardwood', 'roof_deck', 'central_air', 'washer_dryer', 'parking', 'storage'],
  photos: [],
}

const blank = (v) => v === null || v === undefined || String(v).trim() === ''
const plural = (n, word) => `${n} ${word}${n !== 1 ? 's' : ''}`

// The short name of a field in the "Still to do" list.
function fieldName(key, { isSale, photoCount }) {
  return {
    address: 'Street address', city: 'Borough', state: 'State',
    price: isSale ? 'Asking price' : 'Monthly rent',
    bedrooms: 'Bedrooms', bathrooms: 'Bathrooms', property_type: 'Property type',
    security_deposit: 'Security deposit', application_fee: 'Application fee', move_in_fee: 'Move-in fee',
    other_fees: 'Other fees', lease_term_months: 'Lease term', months_free: 'Free months',
    pets_policy: 'Pets policy', photos: `Photos (${photoCount} of ${MIN_PHOTOS})`,
  }[key] || key
}

// The fields of a part. typeIn: the part that holds the property type of a
// sale ('details' on Post your Cuna, 'costs' on Edit Cuna).
export function partFields(id, typeIn = 'details') {
  return [...(PART_FIELDS[id] || []), ...(id === typeIn ? ['property_type'] : [])]
}

// What a part still needs: [{ key, label, message }]. `label` is the short
// name for the list, `message` the sentence shown next to the field.
//   errors      fieldErrors({ form, photoCount })
//   fhBlocked   how many phrases the fair housing scan refuses
//   riskMessage the sentence for wording the risk check refuses ('' if none)
export function partTodo(id, { form, errors = {}, photoCount = 0, videoOk = true, tourOk = true, fhBlocked = 0, riskMessage = '', typeIn = 'details' }) {
  const isSale = form.listing_type === 'sale'
  const out = partFields(id, typeIn).filter(k => errors[k])
    .map(k => ({ key: k, label: fieldName(k, { isSale, photoCount }), message: errors[k] }))
  if (id === 'details') {
    if (fhBlocked > 0) out.push({ key: 'fair_housing_wording', label: 'Description wording', message: 'The description may break fair housing law. Remove the highlighted wording.' })
    if (riskMessage) out.push({ key: 'risk_wording', label: 'Description or price', message: riskMessage })
  }
  if (id === 'photos') {
    if (!videoOk) out.push({ key: 'video_url', label: 'Video link', message: 'The video link must be a YouTube or Vimeo link.' })
    if (!tourOk) out.push({ key: 'tour_3d_url', label: '3D tour link', message: 'The 3D tour link must be a Matterport link.' })
  }
  return out
}

// "Ready" or "3 to do".
export function partMark(n) {
  return n === 0 ? 'Ready' : `${n} to do`
}

// One line that says what a closed part holds.
export function partSummary(id, { form, photoCount = 0, planCount = 0 }) {
  const isSale = form.listing_type === 'sale'
  if (id === 'details') {
    const beds = blank(form.bedrooms) ? '' : Number(form.bedrooms) === 0 ? 'Studio' : `${form.bedrooms} bed`
    const baths = blank(form.bathrooms) ? '' : `${form.bathrooms} bath`
    const parts = [
      isSale ? `For sale${propertyTypeLabel(form.property_type) ? `, ${propertyTypeLabel(form.property_type)}` : ''}` : 'For rent',
      blank(form.address) ? 'no address yet' : form.address,
      blank(form.price) || !Number.isFinite(Number(form.price)) ? 'no price yet' : priceText({ listing_type: form.listing_type, price: Number(form.price) }),
      [beds, baths].filter(Boolean).join(', '),
    ]
    return parts.filter(Boolean).join(' · ')
  }
  if (id === 'costs') {
    if (isSale) {
      const filled = ['common_charges', 'maintenance', 'monthly_taxes', 'tax_deductible_pct', 'financing_allowed_pct'].filter(k => !blank(form[k])).length
      return filled ? `${plural(filled, 'figure')} entered` : 'Nothing entered yet'
    }
    const missing = ['security_deposit', 'application_fee', 'move_in_fee'].filter(k => blank(form[k])).length
    if (missing === 3) return 'No fees entered yet'
    const { leaseTerm } = leaseTerms(form)
    return `$${totalDueAtSigning(form).toLocaleString('en-US')} due at signing · ${leaseTerm} month lease`
  }
  if (id === 'amenities') {
    const n = AMENITIES.filter(([key]) => form[key]).length
    return `${petsPolicyLabel(form.pets_policy) || 'Pets not chosen yet'} · ${n} ${n === 1 ? 'amenity' : 'amenities'}`
  }
  if (id === 'photos') {
    const extra = [planCount > 0 && plural(planCount, 'floor plan'), !blank(form.video_url) && 'video', !blank(form.tour_3d_url) && '3D tour'].filter(Boolean)
    return [`${photoCount} of at least ${MIN_PHOTOS} photos`, ...extra].join(' · ')
  }
  return ''
}

// The "Still to do" list: one row per part that needs something, naming
// every missing thing, then the ticks that come after the parts.
//   parts   partList()
//   todo    { [partId]: partTodo() }
//   ticks   [{ id, label, what }] still unticked (the fair housing box, ...)
// Returns [{ id, label, what, count }]; `id` is where the row jumps to.
export function todoRows({ parts, todo, ticks = [] }) {
  const rows = parts.filter(p => (todo[p.id] || []).length > 0)
    .map(p => ({ id: p.id, label: p.label, what: todo[p.id].map(t => t.label).join(', '), count: todo[p.id].length }))
  return [...rows, ...ticks.map(t => ({ ...t, count: 1 }))]
}

// The same list as one sentence: "The Cuna: Street address. Photos and media: Photos (0 of 3)."
export function todoSentence(rows) {
  return rows.map(r => `${r.label}: ${r.what}.`).join(' ')
}

// The form as the row a ListingCard draws, so the summary can show the card
// a person browsing would see. Built in the browser and sent nowhere. `id`
// is null, so the card links to nothing. `photos` takes saved photo links
// only; a picture still on the device is not a link the card can show.
export function cardListing(form, { neighborhoodName = '', geo = null, photos = [] } = {}) {
  const cols = listingColumns(form, { neighborhoodName, geo })
  const num = (v) => (Number.isFinite(v) ? v : null)
  return {
    ...cols, id: null, status: 'active', photos,
    price: num(cols.price), bedrooms: num(cols.bedrooms), bathrooms: num(cols.bathrooms),
  }
}
