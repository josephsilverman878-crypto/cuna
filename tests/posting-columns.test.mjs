// The listing columns Post listing and Edit listing save, worked out in one
// place (src/components/post/listingColumns.js). These tests hold the old
// per-page mappings, copied word for word from the two pages before they
// were merged, and prove the shared function gives the same columns for a
// create and for an edit: no field gained, none lost, none changed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  listingColumns, leaseTerms, netPreview, saleColumns, geocodeColumns,
} from '../src/components/post/listingColumns.js'
import { amenityNames, cleanOtherFees } from '../src/components/post/formHelpers.js'
import { netEffective } from '../src/lib/netEffective.js'

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

// ---- the old code, as it was in each page (only `user`, the photos and the
// ---- floor plans are passed in, because they came from the page's state).

function oldSaleColumns(form) {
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
function oldGeocodeColumns(g) {
  if (!g) return { lat: null, lng: null, bbl: null, bin: null, geocode_label: null, geocoded_at: null }
  return {
    lat: g.lat, lng: g.lng, bbl: g.bbl, bin: g.bin,
    geocode_label: g.label, geocoded_at: g.geocoded_at || new Date().toISOString(),
  }
}
function oldTerms(form) {
  const isSaleForm = form.listing_type === 'sale'
  const monthsFree = isSaleForm ? 0 : (parseFloat(form.months_free) || 0)
  const leaseTerm = isSaleForm ? 12 : (parseInt(form.lease_term_months) || 12)
  return { monthsFree, leaseTerm }
}

function oldPostInsert(form, { user, neighborhoodName, geo }) {
  const isSaleForm = form.listing_type === 'sale'
  const { monthsFree, leaseTerm } = oldTerms(form)
  const amenitiesArray = amenityNames(form)
  return {
    poster_id: user.id,
    source_url: form.source_url || null,
    source_platform: form.source_platform,
    address: form.address,
    city: form.city,
    state: form.state,
    neighborhood: neighborhoodName || null,
    zip_code: form.zip_code || geo?.zip || null,
    ...oldGeocodeColumns(geo),
    price: parseInt(form.price),
    bedrooms: parseInt(form.bedrooms),
    bathrooms: parseFloat(form.bathrooms),
    sqft: form.sqft ? parseInt(form.sqft) : null,
    description: form.description || null,
    ...oldSaleColumns(form),
    security_deposit: !isSaleForm && form.security_deposit ? parseInt(form.security_deposit) : null,
    application_fee: !isSaleForm && form.application_fee ? parseInt(form.application_fee) : null,
    move_in_fee: !isSaleForm && form.move_in_fee ? parseInt(form.move_in_fee) : null,
    other_fees: isSaleForm ? [] : cleanOtherFees(form.other_fees),
    amenities: amenitiesArray,
    pets_policy: form.pets_policy,
    available_date: form.available_date || null,
    months_free: monthsFree,
    lease_term_months: leaseTerm,
    video_url: form.video_url.trim() || null,
    tour_3d_url: form.tour_3d_url.trim() || null,
    status: 'off_market',
    photos: [],
    floor_plans: [],
  }
}

function oldEditUpdate(form, { neighborhoodName, geo, extra, allFloorPlans, allPhotos }) {
  const isSaleForm = form.listing_type === 'sale'
  const { monthsFree, leaseTerm } = oldTerms(form)
  const amenitiesArray = amenityNames(form)
  return {
    ...extra,
    months_free: monthsFree,
    lease_term_months: leaseTerm,
    video_url: form.video_url.trim() || null,
    tour_3d_url: form.tour_3d_url.trim() || null,
    floor_plans: allFloorPlans,
    address: form.address,
    city: form.city,
    state: form.state,
    neighborhood: neighborhoodName || null,
    zip_code: form.zip_code || geo?.zip || null,
    ...oldGeocodeColumns(geo),
    price: parseInt(form.price),
    bedrooms: parseInt(form.bedrooms),
    bathrooms: parseFloat(form.bathrooms),
    sqft: form.sqft ? parseInt(form.sqft) : null,
    description: form.description || null,
    ...(({ listing_type, ...rest }) => rest)(oldSaleColumns(form)),
    security_deposit: !isSaleForm && form.security_deposit ? parseInt(form.security_deposit) : null,
    application_fee: !isSaleForm && form.application_fee ? parseInt(form.application_fee) : null,
    move_in_fee: !isSaleForm && form.move_in_fee ? parseInt(form.move_in_fee) : null,
    other_fees: isSaleForm ? [] : cleanOtherFees(form.other_fees),
    amenities: amenitiesArray,
    pets_policy: form.pets_policy,
    available_date: form.available_date || null,
    photos: allPhotos,
  }
}

// ---- the new code, the way each page now writes its row.

function newPostInsert(form, { user, neighborhoodName, geo }) {
  return {
    poster_id: user.id,
    source_url: form.source_url || null,
    source_platform: form.source_platform,
    ...listingColumns(form, { neighborhoodName, geo }),
    status: 'off_market',
    photos: [],
    floor_plans: [],
  }
}
function newEditUpdate(form, { neighborhoodName, geo, extra, allFloorPlans, allPhotos }) {
  return {
    ...extra,
    ...listingColumns(form, { neighborhoodName, geo, edit: true }),
    floor_plans: allFloorPlans,
    photos: allPhotos,
  }
}

// ---- forms

const AMENITY_OFF = {
  doorman: false, elevator: false, gym: false, laundry: false, dishwasher: false, hardwood: false,
  roof_deck: false, central_air: false, washer_dryer: false, parking: false, storage: false,
}
const RENT = {
  source_url: 'https://example.com/a', source_platform: 'manual',
  address: '31-12 30th Ave #4B', city: 'Queens', state: 'NY', neighborhood: 'Astoria', zip_code: '11102',
  price: '3200', bedrooms: '2', bathrooms: '1.5', sqft: '850',
  description: 'Bright two bedroom near the N and W.', available_date: '2027-01-01',
  security_deposit: '3200', application_fee: '20', move_in_fee: '', other_fees: [
    { description: 'Amenity fee', amount: '50' }, { description: '', amount: '10' }, { description: 'Key', amount: '' },
  ],
  months_free: '1', lease_term_months: '13', video_url: ' https://youtu.be/abc ', tour_3d_url: '',
  listing_type: 'rent', property_type: '',
  common_charges: '900', maintenance: '', monthly_taxes: '', tax_deductible_pct: '', financing_allowed_pct: '',
  pets_policy: 'cats_only',
  ...AMENITY_OFF, elevator: true, dishwasher: true, washer_dryer: true,
}
const RENT_BLANK = {
  ...RENT, zip_code: '', sqft: '', description: '', available_date: '', security_deposit: '', application_fee: '',
  other_fees: undefined, months_free: '', lease_term_months: '', video_url: '', tour_3d_url: '   ', source_url: '',
  ...AMENITY_OFF,
}
const CONDO = {
  ...RENT, listing_type: 'sale', property_type: 'condo', price: '950000',
  common_charges: '820', maintenance: '1500', monthly_taxes: '610', tax_deductible_pct: '', financing_allowed_pct: '90',
  security_deposit: '5000', application_fee: '100', move_in_fee: '300', months_free: '2', lease_term_months: '24',
  tour_3d_url: 'https://my.matterport.com/show/?m=xyz', parking: true,
}
const COOP = { ...CONDO, property_type: 'coop', maintenance: '1500', tax_deductible_pct: '45' }
const SALE_NO_TYPE = { ...CONDO, property_type: '' }

const GEO = { lat: 40.77, lng: -73.92, bbl: '4005920001', bin: '4012345', label: '31-12 30th Ave, Queens', geocoded_at: '2026-12-01T00:00:00.000Z', zip: '11102' }
const GEO_NO_ZIP = { ...GEO, zip: undefined }

const FORMS = { RENT, RENT_BLANK, CONDO, COOP, SALE_NO_TYPE }
const PLACES = [
  { neighborhoodName: 'Astoria', geo: GEO },
  { neighborhoodName: '', geo: null },
  { neighborhoodName: undefined, geo: GEO_NO_ZIP },
]

test('Post listing: the shared columns give exactly the row the page used to insert', () => {
  const user = { id: 'u-1' }
  for (const [name, form] of Object.entries(FORMS)) {
    for (const place of PLACES) {
      const before = oldPostInsert(form, { user, ...place })
      const after = newPostInsert(form, { user, ...place })
      assert.deepEqual(after, before, name)
      assert.deepEqual(Object.keys(after).sort(), Object.keys(before).sort(), name + ': same columns')
    }
  }
  // A form with a blank zip takes the map point's.
  assert.equal(newPostInsert({ ...RENT, zip_code: '' }, { user, neighborhoodName: '', geo: GEO }).zip_code, '11102')
})

test('Edit listing: the shared columns give exactly the row the page used to update', () => {
  const allFloorPlans = ['https://img.example/plan.png']
  const allPhotos = ['https://img.example/1.jpg', 'https://img.example/2.jpg']
  for (const [name, form] of Object.entries(FORMS)) {
    for (const place of PLACES) {
      for (const extra of [{}, { status: 'active' }]) {
        const args = { ...place, extra, allFloorPlans, allPhotos }
        const before = oldEditUpdate(form, args)
        const after = newEditUpdate(form, args)
        assert.deepEqual(after, before, name)
        assert.deepEqual(Object.keys(after).sort(), Object.keys(before).sort(), name + ': same columns')
        // listing_type is fixed once a listing exists: never sent on an edit.
        assert.equal('listing_type' in after, false, name)
      }
    }
  }
})

test('a geocode without its own time is stamped now, the same as before', () => {
  const g = { ...GEO, geocoded_at: undefined }
  const at = geocodeColumns(g).geocoded_at
  assert.ok(!Number.isNaN(Date.parse(at)))
  assert.deepEqual({ ...geocodeColumns(g), geocoded_at: 'x' }, { ...oldGeocodeColumns(g), geocoded_at: 'x' })
})

test('the parts match the old code too', () => {
  for (const form of Object.values(FORMS)) {
    assert.deepEqual(saleColumns(form), oldSaleColumns(form))
    assert.deepEqual(leaseTerms(form), oldTerms(form))
    assert.equal(netPreview(form), netEffective(parseInt(form.price) || 0, parseFloat(form.months_free) || 0, parseInt(form.lease_term_months) || 12))
  }
  assert.deepEqual(geocodeColumns(null), oldGeocodeColumns(null))
})

test('both pages save through listingColumns() and add only their own columns', () => {
  const post = read('src/pages/PostListing.jsx')
  assert.match(post, /\.\.\.listingColumns\(form, \{ neighborhoodName, geo \}\),/)
  assert.match(post, /status: 'off_market',\n\s+photos: \[\],\n\s+floor_plans: \[\],/)
  const edit = read('src/pages/EditListing.jsx')
  assert.match(edit, /\.\.\.extra,\n\s+\.\.\.listingColumns\(form, \{ neighborhoodName, geo, edit: true \}\),\n\s+floor_plans: allFloorPlans,\n\s+photos: allPhotos,\n\s+\}\)\.eq\('id', id\)/)
  // Neither page writes a form column by hand any more.
  for (const src of [post, edit]) {
    assert.doesNotMatch(src, /price: parseInt\(form\.price\)|other_fees: isSaleForm|saleColumns\(form\)|geocodeColumns\(geo\)/)
    assert.match(src, /const \{ monthsFree, leaseTerm \} = leaseTerms\(form\)/)
    assert.match(src, /const netPreview = netPreviewOf\(form\)/)
  }
})
