// The pure half of the two "Post your Cuna" layout previews
// (src/pages/preview/PostOptionA.jsx and PostOptionB.jsx). Review pages only:
// nothing here, and nothing that uses it, saves, sends or publishes anything.
//
// The rules themselves are NOT rewritten here. Every check is the real one,
// imported from the helpers the real page uses (formHelpers.js,
// listingQuality.js, fairHousing.js, listingRisk.js). The one stand-in is
// firstProblem(): the real order of checks lives inside PostListing's
// handleSubmit, which cannot be imported, so the same checks are run here
// in the same order, without the steps that read or write anything.
// Loads in Node (tests/preview-post.test.mjs).

import { AMENITIES, fieldErrors, formProblem, sectionState, totalDueAtSigning } from '../../post/formHelpers.js'
import { leaseTerms, listingColumns } from '../../post/listingColumns.js'
import { MIN_PHOTOS, validateListing } from '../../../lib/listingQuality.js'
import { scanDescription } from '../../../lib/fairHousing.js'
import { assessListing, blockMessage } from '../../../lib/listingRisk.js'
import { priceText, propertyTypeLabel } from '../../../lib/listingTypes.js'
import { petsPolicyLabel } from '../../../lib/petsPolicy.js'

// Where the integrator mounts the two pages. Each option links to the other.
export const PREVIEW_POST_PATHS = { a: '/preview/post-a', b: '/preview/post-b' }

// The one sentence both pages show on the final button's line.
export const NOTHING_SAVED = 'This is a layout preview. Nothing is saved.'

// The same shape as EMPTY_FORM in src/pages/PostListing.jsx.
export const EMPTY_FORM = {
  source_url: '', source_platform: 'manual',
  address: '', city: '', state: 'NY', neighborhood: '', zip_code: '',
  price: '', bedrooms: '', bathrooms: '', sqft: '',
  description: '', available_date: '',
  security_deposit: '', application_fee: '', move_in_fee: '', other_fees: [],
  listing_type: 'rent', property_type: '',
  common_charges: '', maintenance: '', monthly_taxes: '', tax_deductible_pct: '', financing_allowed_pct: '',
  months_free: '', lease_term_months: '12',
  video_url: '', tour_3d_url: '',
  pets_policy: '',
  doorman: false, elevator: false, gym: false, laundry: false,
  dishwasher: false, hardwood: false, roof_deck: false,
  central_air: false, washer_dryer: false, parking: false, storage: false,
}

// A made-up Cuna, so the page has something to show. No real address and
// no real person. Photos are left out on purpose: the photo rule (at least
// three) is then visible as the one thing still to do.
export const SAMPLE_FORM = {
  ...EMPTY_FORM,
  address: '123 Sample Street, Apt 4B', city: 'Brooklyn',
  price: '3500', bedrooms: '2', bathrooms: '1', sqft: '850',
  description: 'A made-up sample Cuna for this preview. Tall windows, a quiet bedroom and a kitchen with room for a table.',
  security_deposit: '3500', application_fee: '20', move_in_fee: '0',
  pets_policy: 'allowed',
  elevator: true, laundry: true, dishwasher: true,
}

// ---------------------------------------------------------------------------
// What both layouts need to know about the form, worked out once.
// ---------------------------------------------------------------------------
export function formFacts({ form, photoCount = 0, videoOk = true, tourOk = true, fhAck = false }) {
  const fhScan = scanDescription(form.description || '')
  const risk = assessListing({ description: form.description, listingType: form.listing_type, price: form.price, bedrooms: form.bedrooms })
  const errors = fieldErrors({ form, photoCount })
  const ready = sectionState({ form, photoCount, videoOk, tourOk, fhAck, fhBlocked: fhScan.blocked.length })
  // A high-risk wording stops a post on the real page too.
  if (risk.level === 'high') ready.details = false
  return { fhScan, risk, errors, ready, isSale: form.listing_type === 'sale' }
}

// The first thing that stops "Post Cuna", in the order the real page checks:
// { tab, message } or null. tab: 0 details, 1 costs, 2 amenities, 3 photos,
// 4 review. The messages are the real page's own.
export function firstProblem({ form, photoCount = 0, videoOk = true, tourOk = true, fhAck = false }) {
  const scan = scanDescription(form.description || '')
  if (scan.blocked.length > 0) return { tab: 0, message: 'The description may break fair housing law. Remove the highlighted wording.' }
  if (!fhAck) return { tab: 4, message: 'Tick the fair housing box first.' }
  if (!form.pets_policy) return { tab: 2, message: 'Choose a pets policy.' }
  if (!videoOk) return { tab: 3, message: 'The video link must be a YouTube or Vimeo link.' }
  if (!tourOk) return { tab: 3, message: 'The 3D tour link must be a Matterport link.' }
  const isSale = form.listing_type === 'sale'
  if (isSale && !form.property_type) return { tab: 0, message: 'Choose a property type for a Cuna for sale.' }
  const { monthsFree, leaseTerm } = leaseTerms(form)
  if (monthsFree < 0 || monthsFree >= leaseTerm || leaseTerm < 1 || leaseTerm > 36) {
    return { tab: 1, message: 'Free months must be less than the lease term (1 to 36 months).' }
  }
  const problem = formProblem(form)
  if (problem) return problem
  // Required fields the database insists on. On the real page a missing one
  // comes back from the save; here nothing is saved, so it is said up front.
  const errors = fieldErrors({ form, photoCount })
  for (const key of ['address', 'city', 'bedrooms', 'bathrooms']) {
    if (errors[key]) return { tab: 0, message: errors[key] }
  }
  const quality = validateListing({ form, photoCount })
  if (quality.length > 0) return quality[0]
  const risk = assessListing({ description: form.description, listingType: form.listing_type, price: form.price, bedrooms: form.bedrooms })
  if (risk.level === 'high') return { tab: 0, message: blockMessage(risk) }
  return null
}

// ---------------------------------------------------------------------------
// Option A: one small step at a time.
// ---------------------------------------------------------------------------
// `tab` is the part of the real form the step belongs to. `fields` are the
// keys of fieldErrors() that belong on the step.
export function stepList(isSale) {
  return [
    { id: 'type', tab: 0, title: 'Is it for rent or for sale?', short: 'Rent or sale', fields: ['property_type'] },
    { id: 'where', tab: 0, title: 'Where is it?', short: 'Address', fields: ['address', 'city', 'state'] },
    { id: 'basics', tab: 0, title: isSale ? 'The price and the size' : 'The rent and the size', short: isSale ? 'Price and size' : 'Rent and size', fields: ['price', 'bedrooms', 'bathrooms'] },
    isSale
      ? { id: 'costs', tab: 1, title: 'What does a buyer pay each month?', short: 'Monthly charges', fields: [], optional: true }
      : { id: 'costs', tab: 1, title: 'What does a renter pay?', short: 'Fees and lease', fields: ['security_deposit', 'application_fee', 'move_in_fee', 'other_fees', 'lease_term_months', 'months_free'] },
    { id: 'pets', tab: 2, title: 'Are pets allowed?', short: 'Pets', fields: ['pets_policy'] },
    { id: 'amenities', tab: 2, title: 'What does it come with?', short: 'Amenities', fields: [], optional: true },
    { id: 'words', tab: 0, title: 'Describe it in your own words', short: 'Description', fields: [], optional: true },
    { id: 'photos', tab: 3, title: 'Add the photos', short: 'Photos', fields: ['photos'] },
    { id: 'extras', tab: 3, title: 'Floor plans, video and 3D tour', short: 'Floor plans and video', fields: [], optional: true },
    { id: 'review', tab: 4, title: 'Check it over', short: 'Review', fields: [] },
  ]
}

// What a step still needs: plain sentences, the real page's own.
export function stepProblems(step, { form, facts, videoOk = true, tourOk = true }) {
  const out = step.fields.map(k => facts.errors[k]).filter(Boolean)
  if (step.id === 'words') {
    if (facts.fhScan.blocked.length > 0) out.push('The description may break fair housing law. Remove the highlighted wording.')
    if (facts.risk.level === 'high') out.push(blockMessage(facts.risk))
  }
  if (step.id === 'extras') {
    if (!videoOk) out.push('The video link must be a YouTube or Vimeo link.')
    if (!tourOk) out.push('The 3D tour link must be a Matterport link.')
  }
  if (step.id === 'costs' && form.listing_type !== 'sale') {
    const p = formProblem(form)
    if (p && p.tab === 1 && !out.includes(p.message)) out.push(p.message)
  }
  return out
}

// The step to open for a problem from firstProblem().
export function stepForProblem(steps, problem, problemsByStep) {
  const inTab = steps.filter(s => s.tab === problem.tab)
  return (inTab.find(s => (problemsByStep[s.id] || []).length > 0) || inTab[0] || steps[0]).id
}

// Only the errors of the steps (or parts) the person has already tried.
export function shownErrors(errors, fields) {
  return Object.fromEntries(Object.entries(errors).filter(([k]) => fields.includes(k)))
}

// ---------------------------------------------------------------------------
// Option B: one page, parts closed, each with a one-line summary.
// ---------------------------------------------------------------------------
export const PART_FIELDS = {
  details: ['address', 'city', 'state', 'price', 'bedrooms', 'bathrooms', 'property_type'],
  costs: ['security_deposit', 'application_fee', 'move_in_fee', 'other_fees', 'lease_term_months', 'months_free'],
  amenities: ['pets_policy'],
  photos: ['photos'],
}

export function partList(isSale) {
  return [
    { id: 'details', tab: 0, label: 'The Cuna' },
    { id: 'costs', tab: 1, label: isSale ? 'Monthly charges' : 'Fees and lease' },
    { id: 'amenities', tab: 2, label: 'Pets and amenities' },
    { id: 'photos', tab: 3, label: 'Photos and media' },
  ]
}

const blank = (v) => v === null || v === undefined || String(v).trim() === ''
const plural = (n, word) => `${n} ${word}${n !== 1 ? 's' : ''}`

// What a part still needs: plain sentences, the real page's own.
export function partProblems(id, { form, facts, videoOk = true, tourOk = true }) {
  if (id === 'costs' && form.listing_type === 'sale') return []
  const out = (PART_FIELDS[id] || []).map(k => facts.errors[k]).filter(Boolean)
  if (id === 'details') {
    if (facts.fhScan.blocked.length > 0) out.push('The description may break fair housing law. Remove the highlighted wording.')
    if (facts.risk.level === 'high') out.push(blockMessage(facts.risk))
  }
  if (id === 'photos') {
    if (!videoOk) out.push('The video link must be a YouTube or Vimeo link.')
    if (!tourOk) out.push('The 3D tour link must be a Matterport link.')
  }
  return out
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
      return filled ? `${plural(filled, 'figure')} entered` : 'Nothing entered. All optional.'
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

// The form as the row a ListingCard draws, so the page can show the card a
// person browsing would see. Built in the browser, shown once, sent nowhere.
export function previewListing(form) {
  const cols = listingColumns(form, { neighborhoodName: '', geo: null })
  const num = (v) => (Number.isFinite(v) ? v : null)
  return {
    ...cols, id: null, status: 'active', photos: [],
    price: num(cols.price), bedrooms: num(cols.bedrooms), bathrooms: num(cols.bathrooms),
  }
}
