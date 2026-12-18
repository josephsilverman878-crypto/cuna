// The listing columns the Post listing and Edit listing forms save, worked
// out from the form in ONE place. Both pages call listingColumns() and add
// only what is theirs: Post adds poster_id, the source link, the starting
// status and empty photos; Edit adds the photos, the floor plans and a status
// change. A field added here is saved by both, so a field cannot be saved on
// create and lost on edit. Pure: loads in Node (tests/posting-columns.test.mjs).

import { amenityNames, cleanOtherFees } from './formHelpers.js'
import { netEffective } from '../../lib/netEffective.js'

// The sale fields of a form as listing columns (null when blank).
export function saleColumns(form) {
  const n = v => (v === '' || v === null || v === undefined ? null : Number(v))
  const sale = form.listing_type === 'sale'
  return {
    listing_type: sale ? 'sale' : 'rent',
    property_type: sale ? (form.property_type || null) : null,
    common_charges: sale && form.property_type !== 'coop' ? n(form.common_charges) : null,
    maintenance: sale && form.property_type === 'coop' ? n(form.maintenance) : null,
    monthly_taxes: sale && form.property_type !== 'coop' ? n(form.monthly_taxes) : null,
    tax_deductible_pct: sale ? n(form.tax_deductible_pct) : null,
    financing_allowed_pct: sale ? n(form.financing_allowed_pct) : null,
  }
}

// The listing columns a successful geocode fills (all null without a point).
export function geocodeColumns(g) {
  if (!g) return { lat: null, lng: null, bbl: null, bin: null, geocode_label: null, geocoded_at: null }
  return {
    lat: g.lat, lng: g.lng, bbl: g.bbl, bin: g.bin,
    geocode_label: g.label, geocoded_at: g.geocoded_at || new Date().toISOString(),
  }
}

// Free months and the lease term as saved. A sale has neither: 0 and 12.
// The pages check these (free months under the term, 1 to 36) before saving.
export function leaseTerms(form) {
  const sale = form.listing_type === 'sale'
  return {
    monthsFree: sale ? 0 : (parseFloat(form.months_free) || 0),
    leaseTerm: sale ? 12 : (parseInt(form.lease_term_months) || 12),
  }
}

// The net effective rent shown on the form while it is filled in.
export function netPreview(form) {
  return netEffective(parseInt(form.price) || 0, parseFloat(form.months_free) || 0, parseInt(form.lease_term_months) || 12)
}

// Every column the form itself decides, for a new listing and an edit alike.
// `neighborhoodName` is the name from the map point (or what was saved), and
// `geo` the map point. With `edit: true`, listing_type is left out: it is
// fixed once a listing exists (the database refuses a change), so only the
// sale fields travel.
export function listingColumns(form, { neighborhoodName, geo, edit = false } = {}) {
  const sale = form.listing_type === 'sale'
  const { monthsFree, leaseTerm } = leaseTerms(form)
  const { listing_type, ...saleRest } = saleColumns(form)
  return {
    address: form.address,
    city: form.city,
    state: form.state,
    // With a point, the database trigger sets the neighborhood from the
    // map anyway; this is the same value so the dashboard shows it at once.
    neighborhood: neighborhoodName || null,
    zip_code: form.zip_code || geo?.zip || null,
    ...geocodeColumns(geo),
    price: parseInt(form.price),
    bedrooms: parseInt(form.bedrooms),
    bathrooms: parseFloat(form.bathrooms),
    sqft: form.sqft ? parseInt(form.sqft) : null,
    description: form.description || null,
    ...(edit ? {} : { listing_type }),
    ...saleRest,
    security_deposit: !sale && form.security_deposit ? parseInt(form.security_deposit) : null,
    application_fee: !sale && form.application_fee ? parseInt(form.application_fee) : null,
    move_in_fee: !sale && form.move_in_fee ? parseInt(form.move_in_fee) : null,
    other_fees: sale ? [] : cleanOtherFees(form.other_fees),
    amenities: amenityNames(form),
    pets_policy: form.pets_policy,
    available_date: form.available_date || null,
    months_free: monthsFree,
    lease_term_months: leaseTerm,
    video_url: form.video_url.trim() || null,
    tour_3d_url: form.tour_3d_url.trim() || null,
  }
}
