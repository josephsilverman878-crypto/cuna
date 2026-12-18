// Bulk posting by CSV (wave 4, item 4.7). A template the poster downloads,
// a parser for what they upload, row-by-row validation that reuses the
// single-listing rules (listingQuality.js + fairHousing.js), and the insert
// payload for a validated row. Nothing is created until the poster has seen
// the preview and pressed the button.

import { validateListing } from './listingQuality.js'
import { PETS_POLICY_OPTIONS } from './petsPolicy.js'
import { PROPERTY_TYPES } from './listingTypes.js'

export const CSV_COLUMNS = [
  { key: 'address', required: true, help: 'Street address with unit, e.g. 342 9th Street #3' },
  { key: 'city', required: true, help: 'Brooklyn, Manhattan, Queens, Bronx or Staten Island' },
  { key: 'zip_code', required: false, help: '5 digits' },
  { key: 'listing_type', required: true, help: 'rent or sale' },
  { key: 'property_type', required: false, help: 'sale only: condo, coop, townhouse, multi_family' },
  { key: 'price', required: true, help: 'monthly rent or sale price, digits only' },
  { key: 'bedrooms', required: true, help: '0 for a studio' },
  { key: 'bathrooms', required: true, help: 'e.g. 1 or 1.5' },
  { key: 'sqft', required: false, help: '' },
  { key: 'description', required: false, help: 'the apartment, not the tenant you want' },
  { key: 'pets_policy', required: true, help: 'allowed, cats_only or none' },
  { key: 'available_date', required: false, help: 'YYYY-MM-DD, e.g. 2026-12-01 (12/1/2026 also works)' },
  { key: 'security_deposit', required: true, help: 'rentals: dollars as a number (3400), 0 if none, never words' },
  { key: 'application_fee', required: true, help: 'rentals: dollars as a number (20), 0 if none, never words' },
  { key: 'move_in_fee', required: true, help: 'rentals: dollars as a number, 0 if none, never words' },
  { key: 'other_fees', required: false, help: 'rentals: any other fee as name:amount, separated by |, e.g. Amenity fee:50|Pet fee:25. Leave empty if none' },
  { key: 'lease_term_months', required: false, help: 'rentals: 1-36, default 12' },
  { key: 'months_free', required: false, help: 'rentals: free months on the lease, default 0' },
  { key: 'amenities', required: false, help: 'separated by |, e.g. Doorman|Elevator|Laundry' },
  { key: 'photo_urls', required: true, help: 'at least 3 public image links separated by |' },
  { key: 'common_charges', required: false, help: 'sale: monthly' },
  { key: 'maintenance', required: false, help: 'sale (co-op): monthly' },
  { key: 'monthly_taxes', required: false, help: 'sale: monthly' },
]

const AMENITY_WORDS = ['Doorman', 'Elevator', 'Gym', 'Laundry', 'Dishwasher', 'Hardwood floors', 'Roof deck', 'Central air', 'Washer/dryer', 'Parking', 'Storage']

function csvCell(v) {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function templateCsv() {
  const header = CSV_COLUMNS.map(c => c.key).join(',')
  const helpRow = CSV_COLUMNS.map(c => csvCell(c.help)).join(',')
  const example = [
    '342 9th Street #3', 'Brooklyn', '11215', 'rent', '', '3400', '1', '1', '650',
    'Sunny one-bedroom with a renovated kitchen, hardwood floors and a south-facing living room.',
    'cats_only', '2026-12-01', '3400', '20', '0', '', '12', '1', 'Laundry|Dishwasher|Hardwood floors',
    'https://example.com/photo1.jpg|https://example.com/photo2.jpg|https://example.com/photo3.jpg', '', '', '',
  ].map(csvCell).join(',')
  return `${header}\n${helpRow}\n${example}\n`
}

// RFC 4180-style parser: quoted fields, doubled quotes, CRLF or LF.
export function parseCsv(text) {
  const rows = []
  let row = [], field = '', inQuotes = false
  // `line` is the line of the FILE being read, so the Row number on the page
  // is the one a spreadsheet or a text editor shows, blank lines and cells
  // with a line break in them included. A row is numbered by where it starts.
  let line = 1, startLine = 1
  const src = String(text || '').replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++ } else inQuotes = false
      } else {
        field += ch
        if (ch === '\n' || (ch === '\r' && src[i + 1] !== '\n')) line++
      }
    } else if (ch === '"') inQuotes = true
    else if (ch === ',') { row.push(field); field = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(field); row.line = startLine; rows.push(row); row = []; field = ''
      line++; startLine = line
    } else field += ch
  }
  if (field !== '' || row.length) { row.push(field); row.line = startLine; rows.push(row) }
  const nonEmpty = rows.filter(r => r.some(c => String(c).trim() !== ''))
  if (!nonEmpty.length) return { header: [], records: [] }
  const header = nonEmpty[0].map(h => h.trim().toLowerCase())
  const records = nonEmpty.slice(1).map((r) => {
    const o = { _line: r.line }
    header.forEach((h, j) => { o[h] = (r[j] ?? '').trim() })
    return o
  })
  // The template's second row is the help row; drop it if it came back.
  return { header, records: records.filter(r => !(r.address || '').startsWith('Street address with unit')) }
}

function splitList(v) {
  return String(v || '').split('|').map(s => s.trim()).filter(Boolean)
}

// A dollar column (the price, a fee, or a monthly cost on a sale). Returns
// { value, problem }: `value` is plain digits ("3400") ready for Number(), or
// '' for an empty cell. Anything that is not a number is a problem and is
// never turned into an empty cell: "one month" used to be saved as no fee at
// all. "$3,400" and "3,400.00" are read as what they say. Whole dollars only,
// like the single form: "20.50" is refused, not rounded behind the poster's back.
export function readMoney(raw) {
  const text = String(raw ?? '').trim()
  if (text === '') return { value: '', problem: null }
  const cleaned = text.replace(/^\$\s*/, '')
  const hit = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(cleaned)
  if (hit) {
    if (hit[2] && Number(hit[2]) !== 0) return { value: text, problem: 'cents' }
    return { value: hit[1].replace(/,/g, ''), problem: null }
  }
  if (/^-/.test(cleaned)) return { value: text, problem: 'negative' }
  return { value: text, problem: /[a-z]/i.test(text) ? 'words' : 'format' }
}

const MONEY_LABELS = {
  security_deposit: 'security deposit', application_fee: 'application fee', move_in_fee: 'move-in fee',
  common_charges: 'common charges', maintenance: 'maintenance', monthly_taxes: 'monthly taxes',
}

function moneyMessage(key, raw, problem) {
  const shown = String(raw).trim().slice(0, 40)
  if (problem === 'cents') return `${key}: "${shown}" has cents. Write whole dollars, like ${key === 'application_fee' ? '20' : '3400'}.`
  if (key === 'price') return `price: "${shown}" is not a number we can read. Write the price in dollars, like 3400.`
  if (problem === 'negative') return `${key}: "${shown}" is below zero. Write the ${MONEY_LABELS[key]} as a number, 0 if there is none.`
  if (problem === 'words') return `${key}: "${shown}" is words, not a number. Write the ${MONEY_LABELS[key]} in dollars, like 3400, or 0 if there is none.`
  return `${key}: "${shown}" is not a number we can read. Write the ${MONEY_LABELS[key]} in dollars, like 3400, or 0 if there is none.`
}

// The other_fees column: "Amenity fee:50|Pet fee:25". Each part is a name,
// a colon, and a dollar amount read like any other fee (readMoney), so a fee
// in words is refused, never saved as $0. The amount is after the LAST
// colon, so a name may hold one. The saved shape is the single form's
// (cleanOtherFees in src/components/post/formHelpers.js):
// [{ description, amount }], whole dollars. Returns { fees, problems }.
export const OTHER_FEE_NAME_MAX = 80
// No renter-paid broker fee can be listed on Cuna (FARE Act), so a fee whose
// name says broker, commission or finder is refused, not saved.
const BROKER_FEE_WORDS = /\b(broker(age)?|commission|finder'?s?)\b/i
export function readOtherFees(raw) {
  const fees = [], problems = []
  splitList(raw).forEach((part, i) => {
    const at = part.lastIndexOf(':')
    const name = (at === -1 ? part : part.slice(0, at)).trim()
    const amountText = at === -1 ? '' : part.slice(at + 1).trim()
    const shown = part.slice(0, 60)
    if (!name) { problems.push(`other_fees: "${shown}" has an amount but no name. Write it as name:amount, like Amenity fee:50.`); return }
    if (name.length > OTHER_FEE_NAME_MAX) { problems.push(`other_fees: fee ${i + 1} has a name longer than ${OTHER_FEE_NAME_MAX} characters. Shorten it.`); return }
    if (BROKER_FEE_WORDS.test(name)) { problems.push(`other_fees: "${shown}" looks like a broker fee. Under the FARE Act a renter does not pay the listing agent's fee, so Cuna does not list one. Remove it.`); return }
    if (!amountText) { problems.push(`other_fees: "${shown}" has no amount. Write it as name:amount, like ${name}:50, or remove it.`); return }
    const read = readMoney(amountText)
    if (read.problem === 'cents') { problems.push(`other_fees: "${shown}" has cents. Write whole dollars, like ${name}:50.`); return }
    if (read.problem === 'negative') { problems.push(`other_fees: "${shown}" is below zero. Write the amount as 0 or more.`); return }
    if (read.problem) { problems.push(`other_fees: "${shown}" does not end in an amount we can read. Write it as name:amount, like ${name}:50.`); return }
    fees.push({ description: name, amount: parseInt(read.value, 10) })
  })
  return { fees, problems }
}

// A date column. Returns { value, problem }: `value` is YYYY-MM-DD or ''.
// Accepts YYYY-MM-DD and the M/D/YYYY that a spreadsheet in the US writes
// when it saves a CSV. The day must exist (no February 30) and the date
// cannot be more than two years ahead, which is nearly always a typed year.
export function readDate(raw, today = new Date()) {
  const text = String(raw ?? '').trim()
  if (text === '') return { value: '', problem: null }
  let y, m, d
  let hit = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text)
  if (hit) { y = +hit[1]; m = +hit[2]; d = +hit[3] } else {
    hit = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text)
    if (!hit) return { value: text, problem: 'format' }
    m = +hit[1]; d = +hit[2]; y = +hit[3]
  }
  const real = new Date(Date.UTC(y, m - 1, d))
  if (real.getUTCFullYear() !== y || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) return { value: text, problem: 'not_real' }
  const value = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  if (y < 2000) return { value, problem: 'too_old' }
  const limit = new Date(Date.UTC(today.getFullYear() + 2, today.getMonth(), today.getDate()))
  if (real > limit) return { value, problem: 'too_far' }
  return { value, problem: null }
}

function dateMessage(key, raw, problem) {
  const shown = String(raw).trim().slice(0, 40)
  if (problem === 'not_real') return `${key}: "${shown}" is not a day on the calendar. Check the month and the day.`
  if (problem === 'too_old') return `${key}: "${shown}" is too long ago. Check the year.`
  if (problem === 'too_far') return `${key}: "${shown}" is more than two years away. Check the year.`
  return `${key}: "${shown}" is not a date we can read. Write it as YYYY-MM-DD, like 2026-12-01.`
}

// Turns a CSV record into the form shape validateListing() expects, then
// adds the CSV-specific checks. Returns { form, photos, errors: [string] }.
export function validateRow(rec, today = new Date()) {
  const errors = []
  const listingType = (rec.listing_type || 'rent').toLowerCase() === 'sale' ? 'sale' : (rec.listing_type || '').toLowerCase() === 'rent' || !rec.listing_type ? 'rent' : null
  if (!listingType) errors.push('listing_type must be rent or sale')
  const form = {
    address: rec.address || '', city: rec.city || '', state: 'NY', zip_code: rec.zip_code || '',
    listing_type: listingType || 'rent',
    property_type: (rec.property_type || '').toLowerCase(),
    price: rec.price || '', bedrooms: rec.bedrooms || '', bathrooms: rec.bathrooms || '', sqft: rec.sqft || '',
    description: rec.description || '', pets_policy: (rec.pets_policy || '').toLowerCase(),
    available_date: rec.available_date || '',
    security_deposit: rec.security_deposit ?? '', application_fee: rec.application_fee ?? '', move_in_fee: rec.move_in_fee ?? '',
    lease_term_months: rec.lease_term_months || '12', months_free: rec.months_free || '0',
    common_charges: rec.common_charges || '', maintenance: rec.maintenance || '', monthly_taxes: rec.monthly_taxes || '',
  }
  // Dollar columns: read each one, keep the plain digits, refuse the rest.
  const moneyKeys = form.listing_type === 'sale'
    ? ['common_charges', 'maintenance', 'monthly_taxes']
    : ['security_deposit', 'application_fee', 'move_in_fee']
  moneyKeys.forEach(key => {
    const read = readMoney(rec[key])
    if (read.problem) errors.push(moneyMessage(key, rec[key], read.problem))
    else form[key] = read.value
  })
  // The price is read the same way, so "$3,200" is 3200 and not two errors.
  const price = readMoney(rec.price)
  if (price.problem) errors.push(moneyMessage('price', rec.price, price.problem))
  else form.price = price.value
  // Other fees: rentals only, the same as the single form (a sale saves none).
  // On a sale row a filled cell is refused rather than dropped without a word.
  let otherFees = []
  if (String(rec.other_fees ?? '').trim()) {
    if (form.listing_type === 'sale') errors.push('other_fees: other fees are for rentals. Leave this empty on a sale and use common_charges, maintenance or monthly_taxes.')
    else {
      const read = readOtherFees(rec.other_fees)
      errors.push(...read.problems)
      otherFees = read.fees
    }
  }
  form.other_fees = otherFees
  const date = readDate(rec.available_date, today)
  if (date.problem) errors.push(dateMessage('available_date', rec.available_date, date.problem))
  else form.available_date = date.value

  const photos = splitList(rec.photo_urls).filter(u => /^https?:\/\//i.test(u))

  CSV_COLUMNS.filter(c => c.required).forEach(c => {
    if (c.key === 'photo_urls') return
    if (['security_deposit', 'application_fee', 'move_in_fee'].includes(c.key) && form.listing_type === 'sale') return
    if (!String(rec[c.key] ?? '').trim()) errors.push(`${c.key} is required`)
  })
  if (!/^[A-Za-z .'-]+$/.test(form.city) || !['brooklyn', 'manhattan', 'queens', 'bronx', 'the bronx', 'staten island', 'new york'].includes(form.city.toLowerCase())) {
    errors.push('city must be a New York City borough')
  }
  if (form.zip_code && !/^\d{5}$/.test(form.zip_code)) errors.push('zip_code must be 5 digits')

  if (!/^\d+$/.test(String(form.bedrooms))) errors.push('bedrooms must be a whole number')
  if (!/^\d+(\.5)?$/.test(String(form.bathrooms))) errors.push('bathrooms must be a number like 1 or 1.5')
  if (form.sqft && !/^\d+$/.test(form.sqft)) errors.push('sqft must be digits only')
  if (!PETS_POLICY_OPTIONS.some(o => o.value === form.pets_policy)) errors.push('pets_policy must be allowed, cats_only or none')
  if (form.listing_type === 'sale' && !PROPERTY_TYPES.some(t => t.value === form.property_type)) {
    errors.push(`property_type must be one of ${PROPERTY_TYPES.map(t => t.value).join(', ')} for a sale`)
  }
  if (form.listing_type === 'rent') {
    const term = Number(form.lease_term_months), free = Number(form.months_free)
    if (!(Number.isInteger(term) && term >= 1 && term <= 36)) errors.push('lease_term_months must be a whole number from 1 to 36')
    if (!(free >= 0 && free < term)) errors.push('months_free must be a number, 0 or more and less than the lease term')
  }
  const unknownAmenities = splitList(rec.amenities).filter(a => !AMENITY_WORDS.some(w => w.toLowerCase() === a.toLowerCase()))
  if (unknownAmenities.length) errors.push(`unknown amenities: ${unknownAmenities.join(', ')} (allowed: ${AMENITY_WORDS.join(', ')})`)

  // An unreadable price already has its own line above; "Enter a price." after it says nothing new.
  validateListing({ form, photoCount: photos.length }).forEach(e => { if (!(price.problem && e.message === 'Enter a price.')) errors.push(e.message) })
  return { form, photos, amenities: splitList(rec.amenities).map(a => AMENITY_WORDS.find(w => w.toLowerCase() === a.toLowerCase())).filter(Boolean), errors }
}

export function rowToInsert({ form, photos, amenities }, posterId, geo, neighborhoodName) {
  const isSale = form.listing_type === 'sale'
  const num = v => (v === '' || v === null || v === undefined ? null : Number(v))
  return {
    poster_id: posterId,
    source_platform: 'csv',
    address: form.address, city: form.city, state: 'NY',
    zip_code: form.zip_code || geo?.zip || null,
    neighborhood: neighborhoodName || null,
    lat: geo?.lat ?? null, lng: geo?.lng ?? null, bbl: geo?.bbl ?? null, bin: geo?.bin ?? null,
    geocode_label: geo?.label ?? null, geocoded_at: geo ? new Date().toISOString() : null,
    listing_type: form.listing_type,
    property_type: isSale ? form.property_type : null,
    price: Number(form.price), bedrooms: Number(form.bedrooms), bathrooms: Number(form.bathrooms),
    sqft: num(form.sqft),
    description: form.description || null,
    pets_policy: form.pets_policy,
    available_date: form.available_date || null,
    security_deposit: isSale ? null : num(form.security_deposit),
    application_fee: isSale ? null : num(form.application_fee),
    move_in_fee: isSale ? null : num(form.move_in_fee),
    other_fees: isSale ? [] : (form.other_fees || []).map(f => ({ description: f.description, amount: f.amount })),
    lease_term_months: isSale ? 12 : Number(form.lease_term_months || 12),
    months_free: isSale ? 0 : Number(form.months_free || 0),
    common_charges: isSale ? num(form.common_charges) : null,
    maintenance: isSale ? num(form.maintenance) : null,
    monthly_taxes: isSale ? num(form.monthly_taxes) : null,
    amenities,
    photos,
    floor_plans: [],
    status: 'active',
  }
}
