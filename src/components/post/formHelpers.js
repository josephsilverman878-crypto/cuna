// The pure half of the Post listing and Edit listing forms: the section
// list, the amenity names, the review rows and the hints shown next to a
// field. Nothing here reads or writes anything, and nothing here decides
// whether a listing may be saved: the gates are in each page's handleSubmit
// and in src/lib/listingQuality.js. These only DESCRIBE those gates so the
// form can show them next to the field. Loads in Node (tests/post-form.test.mjs).

import { MIN_PHOTOS, priceProblem } from '../../lib/listingQuality.js'
import { propertyTypeLabel } from '../../lib/listingTypes.js'
import { petsPolicyLabel } from '../../lib/petsPolicy.js'

// The five parts of the form, in order. The index is the old "tab" number
// that validateListing() and the listing checkup still hand back
// (0 details, 1 costs, 2 amenities, 3 photos, 4 review).
export const SECTION_IDS = ['details', 'costs', 'amenities', 'photos', 'review']

export function sectionList(isSale) {
  return [
    { id: 'details', label: 'Details' },
    { id: 'costs', label: isSale ? 'Sale details' : 'Costs and fees' },
    { id: 'amenities', label: 'Pets and amenities' },
    { id: 'photos', label: 'Photos and media' },
    { id: 'review', label: 'Review' },
  ]
}

export function sectionForTab(tab) {
  return SECTION_IDS[tab] || SECTION_IDS[0]
}

// key in the form, the name stored in listings.amenities, the words on the chip.
// The stored names and their order are what both forms have always saved.
export const AMENITIES = [
  ['doorman', 'Doorman', 'Doorman'],
  ['elevator', 'Elevator', 'Elevator'],
  ['gym', 'Gym', 'Gym'],
  ['laundry', 'Laundry', 'Laundry in building'],
  ['dishwasher', 'Dishwasher', 'Dishwasher'],
  ['hardwood', 'Hardwood floors', 'Hardwood floors'],
  ['roof_deck', 'Roof deck', 'Roof deck'],
  ['central_air', 'Central air', 'Central air'],
  ['washer_dryer', 'Washer/dryer', 'Washer/dryer in unit'],
  ['parking', 'Parking', 'Parking'],
  ['storage', 'Storage', 'Storage'],
]

// The amenities array saved with the listing: stored names, form order.
export function amenityNames(form) {
  return AMENITIES.filter(([key]) => form[key]).map(([, stored]) => stored)
}

// The form's amenity ticks, from a saved amenities array.
export function amenityFlags(saved) {
  const list = saved || []
  return Object.fromEntries(AMENITIES.map(([key, stored]) => [key, list.includes(stored)]))
}

export function totalDueAtSigning(form) {
  const rent = parseInt(form.price) || 0
  const deposit = parseInt(form.security_deposit) || 0
  const appFee = parseInt(form.application_fee) || 0
  const moveIn = parseInt(form.move_in_fee) || 0
  const other = (form.other_fees || []).reduce((sum, f) => sum + (parseInt(f.amount) || 0), 0)
  return rent + deposit + appFee + moveIn + other
}

const blank = (v) => v === null || v === undefined || String(v).trim() === ''

// The borough is a fixed choice, the way bulk upload has always asked for
// it. It is saved in the listing's city column; the state is always NY.
export const BOROUGHS = ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island']
// Older listings may hold these in the city column; they stay valid.
const OLD_CITY_NAMES = ['new york', 'the bronx']
export function isBorough(city) {
  const c = String(city ?? '').trim().toLowerCase()
  return BOROUGHS.some(b => b.toLowerCase() === c) || OLD_CITY_NAMES.includes(c)
}
// The choices for the borough field: the five, plus whatever is already in
// the form (an older listing, or a value from "Fill from notes") so it is
// shown instead of silently dropped.
export function boroughOptions(current) {
  const c = String(current ?? '').trim()
  return c && !BOROUGHS.includes(c) ? [...BOROUGHS, c] : BOROUGHS
}
// What an option reads as. A value that is not a borough ("Astoria" on an
// older listing) says so, because the form will not save until it is changed.
export function boroughLabel(value) {
  return isBorough(value) ? value : `${value} (choose a borough)`
}

// The pattern for "is a live listing already at this address?", asked before
// anything is saved (the database index compares the address the same way:
// trimmed, single spaces, any capitals). '' when the address cannot be asked
// about safely; the database still refuses the duplicate later.
export function duplicatePattern(address) {
  const text = String(address ?? '').trim().replace(/\s+/g, ' ')
  // PostgREST reads * as "anything" in this kind of filter and it cannot be escaped.
  if (!text || text.includes('*')) return ''
  return text.replace(/[\\%_]/g, '\\$&')
}

// An "other fee" row that is half filled in. A row with a name and no amount
// used to be dropped without a word, so the fee never reached the listing.
// Returns what to fix, or null. A row with nothing in it is just ignored.
export function otherFeeProblem(fees) {
  const list = Array.isArray(fees) ? fees : []
  for (let i = 0; i < list.length; i++) {
    const name = String(list[i]?.description ?? '').trim()
    const amount = String(list[i]?.amount ?? '').trim()
    if (!name && !amount) continue
    if (!amount) return `Other fee ${i + 1} (${name}) has no amount. Enter the amount, or remove the fee.`
    if (!name) return `Other fee ${i + 1} has an amount but no name. Say what it is, or remove the fee.`
    if (!Number.isFinite(Number(amount)) || Number(amount) < 0) return `Other fee ${i + 1} (${name}) needs an amount of 0 or more.`
  }
  return null
}

// The other fees as they are saved: complete rows only, amounts as whole dollars.
export function cleanOtherFees(fees) {
  return (Array.isArray(fees) ? fees : [])
    .map(f => ({ description: String(f?.description ?? '').trim(), amount: String(f?.amount ?? '').trim() }))
    .filter(f => f.description && f.amount !== '')
    .map(f => ({ description: f.description, amount: parseInt(f.amount) }))
}

// Gates of the two forms that are not in validateListing (that one is shared
// with bulk upload, which has its own checks for these): { tab, message } or null.
export function formProblem(form) {
  // The four the summary lists under "Still to do" for every listing. Nothing
  // else stops a listing with no borough: the address lookup falls back to
  // "New York", and validateListing() does not ask for these.
  if (blank(form.address)) return { tab: 0, message: 'Enter the street address.' }
  if (blank(form.city)) return { tab: 0, message: 'Choose the borough.' }
  if (blank(form.bedrooms)) return { tab: 0, message: 'Enter the number of bedrooms. A studio is 0.' }
  if (blank(form.bathrooms)) return { tab: 0, message: 'Enter the number of bathrooms.' }
  if (!blank(form.city) && !isBorough(form.city)) return { tab: 0, message: 'Choose one of the five boroughs.' }
  if (form.listing_type !== 'sale') {
    const fee = otherFeeProblem(form.other_fees)
    if (fee) return { tab: 1, message: fee }
  }
  return null
}
const dollars = (v) => '$' + parseInt(v).toLocaleString()
const plural = (n, word) => `${n} ${word}${n !== 1 ? 's' : ''}`

// What the form shows next to a field once the poster has pressed the main
// button. Each line mirrors a gate that already exists (handleSubmit,
// validateListing, or a column the database requires).
export function fieldErrors({ form, photoCount = 0 }) {
  const e = {}
  const isSale = form.listing_type === 'sale'
  if (blank(form.address)) e.address = 'Enter the street address.'
  if (blank(form.city)) e.city = 'Choose the borough.'
  else if (!isBorough(form.city)) e.city = 'Choose one of the five boroughs.'
  if (blank(form.state)) e.state = 'Enter the state.'
  const price = priceProblem(form.listing_type, form.price)
  if (price) e.price = price
  if (blank(form.bedrooms)) e.bedrooms = 'Enter the number of bedrooms. A studio is 0.'
  if (blank(form.bathrooms)) e.bathrooms = 'Enter the number of bathrooms.'
  if (isSale && !form.property_type) e.property_type = 'Choose a property type.'
  if (!isSale) {
    for (const key of ['security_deposit', 'application_fee', 'move_in_fee']) {
      if (blank(form[key])) e[key] = 'Enter an amount, even when it is $0.'
      else if (Number(form[key]) < 0) e[key] = 'Fees cannot be negative.'
    }
    if (!blank(form.security_deposit) && Number(form.security_deposit) > Number(form.price)) {
      e.security_deposit = "New York caps the security deposit at one month's rent."
    }
    const fee = otherFeeProblem(form.other_fees)
    if (fee) e.other_fees = fee
    const monthsFree = parseFloat(form.months_free) || 0
    const leaseTerm = parseInt(form.lease_term_months) || 12
    if (leaseTerm < 1 || leaseTerm > 36) e.lease_term_months = 'Enter 1 to 36 months.'
    else if (monthsFree < 0 || monthsFree >= leaseTerm) e.months_free = 'Free months must be less than the lease term.'
  }
  if (!form.pets_policy) e.pets_policy = 'Choose a pets policy.'
  if (photoCount < MIN_PHOTOS) e.photos = `Add at least ${MIN_PHOTOS} photos (${photoCount} so far).`
  return e
}

const SECTION_FIELDS = {
  details: ['address', 'city', 'state', 'price', 'bedrooms', 'bathrooms'],
  costs: ['security_deposit', 'application_fee', 'move_in_fee', 'other_fees', 'lease_term_months', 'months_free'],
  amenities: ['pets_policy'],
  photos: ['photos'],
}

// Which parts are ready, for the section list. A hint only.
// typeIn: the part that holds the property type of a sale ('details' on
// Post listing, 'costs' on Edit listing).
export function sectionState({ form, photoCount = 0, videoOk = true, tourOk = true, fhAck = false, fhBlocked = 0, typeIn = 'details' }) {
  const errors = fieldErrors({ form, photoCount })
  const clean = (id) => !SECTION_FIELDS[id].some(k => errors[k]) && !(id === typeIn && errors.property_type)
  return {
    details: clean('details') && fhBlocked === 0,
    costs: clean('costs'),
    amenities: clean('amenities'),
    photos: clean('photos') && videoOk && tourOk,
    review: Boolean(fhAck),
  }
}

// The summary table in the Review part: [label, value, missing?].
export function reviewRows({ form, neighborhoodName, geo, photoCount = 0, planCount = 0, netPreview = 0 }) {
  const isSale = form.listing_type === 'sale'
  const none = (label, text = 'Not set') => [label, text, true]
  const money = (label, v, suffix = '') => (blank(v) ? none(label) : [label, dollars(v) + suffix])
  const typeName = propertyTypeLabel(form.property_type)
  const rows = [
    ['Cuna', isSale ? `For sale · ${typeName || 'property type not chosen'}` : 'For rent'],
    blank(form.address) ? none('Address') : ['Address', form.address + (neighborhoodName ? ` · ${neighborhoodName}` : '')],
    blank(form.city) ? none('Borough', 'Not chosen') : ['Borough', `${form.city}, ${form.state} ${form.zip_code}`.trim()],
    geo ? ['Map', geo.label || 'Placed on the map'] : none('Map', 'Not on the map: address not found'),
    isSale ? money('Asking price', form.price) : money('Rent', form.price, '/mo'),
    blank(form.bedrooms) ? none('Bedrooms') : ['Bedrooms', form.bedrooms],
    blank(form.bathrooms) ? none('Bathrooms') : ['Bathrooms', form.bathrooms],
    blank(form.sqft) ? none('Square feet') : ['Square feet', form.sqft],
    ['Available', form.available_date || 'Immediately'],
  ]
  if (isSale) {
    if (form.property_type === 'coop') rows.push(money('Maintenance', form.maintenance, '/mo'))
    else {
      const parts = [!blank(form.common_charges) && `${dollars(form.common_charges)} common`, !blank(form.monthly_taxes) && `${dollars(form.monthly_taxes)} taxes`].filter(Boolean)
      rows.push(parts.length ? ['Charges and taxes', parts.join(', ')] : none('Charges and taxes'))
    }
    rows.push(blank(form.tax_deductible_pct) ? none('Tax deductible') : ['Tax deductible', `${form.tax_deductible_pct}%`])
    rows.push(blank(form.financing_allowed_pct) ? none('Financing allowed') : ['Financing allowed', `${form.financing_allowed_pct}%`])
  } else {
    rows.push(money('Security deposit', form.security_deposit))
    rows.push(money('Application fee', form.application_fee))
    rows.push(money('Move-in fee', form.move_in_fee))
    rows.push(['Other fees', (form.other_fees || []).length
      ? form.other_fees.map(f => `${f.description || 'No name'}: ${blank(f.amount) ? 'no amount' : '$' + parseInt(f.amount).toLocaleString()}`).join(', ')
      : 'None'])
    rows.push(['Broker fee', 'None paid by the renter'])
    rows.push(['Total at signing', `$${totalDueAtSigning(form).toLocaleString()}`])
    const free = parseFloat(form.months_free) > 0
    rows.push(['Lease', `${parseInt(form.lease_term_months) || 12} months${free ? `, ${form.months_free} free, net effective $${netPreview.toLocaleString()}/mo` : ''}`])
  }
  rows.push(['Photos', plural(photoCount, 'photo') + (planCount ? ` · ${plural(planCount, 'floor plan')}` : ''), photoCount < MIN_PHOTOS])
  rows.push(['Video and 3D', [String(form.video_url || '').trim() && 'video', String(form.tour_3d_url || '').trim() && '3D tour'].filter(Boolean).join(', ') || 'None'])
  const pets = petsPolicyLabel(form.pets_policy)
  rows.push(pets ? ['Pets', pets] : none('Pets', 'Not chosen'))
  rows.push(['Amenities', amenityNames(form).join(', ') || 'None selected'])
  return rows
}

// A failed save in plain words. The database's own message for a missing
// required column names the column, which is enough to say what to fill in.
const COLUMN_WORDS = { address: 'the street address', city: 'the borough', state: 'the state', price: 'the price', bedrooms: 'the bedrooms', bathrooms: 'the bathrooms', pets_policy: 'the pets policy' }
export function missingColumnMessage(err) {
  if (!err || err.code !== '23502') return null
  const column = /column "([^"]+)"/.exec(err.message || '')?.[1]
  return `Something is missing: fill in ${COLUMN_WORDS[column] || 'every required field'} and try again.`
}
