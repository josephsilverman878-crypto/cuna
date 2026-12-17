// Agent verification: the rules, shared by the server (api/_verify*.js) and
// the browser. Pure: no network, no database, no build-time flags, no clock.
// Contract: docs/verification-build-contract.md, section 2.
//
// The State data is New York's public "Active Real Estate Licensees" list
// (data.ny.gov, yg7h-zjbf). Only a number a signed-in person typed is ever
// looked up. Nothing here builds a list of agents.

import { FREE_MAIL } from './emailDomainCheck.js'

export const DATASET_ID = 'yg7h-zjbf'

// Upper case, accents stripped, every run of anything else becomes one
// space. Must give the same answer as SQL verify_norm_key().
export function normKey(s) {
  return String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ').trim()
}

// A license number as the State writes it: 8 to 12 letters and digits.
export function licenseKey(input) {
  const k = String(input ?? '').toUpperCase().replace(/[\s-]+/g, '')
  return /^[A-Z0-9]{8,12}$/.test(k) ? k : ''
}

// Middle initials are one letter and are dropped.
export function nameTokens(s) {
  return normKey(s).split(' ').filter(t => t.length > 1)
}

// "Jane Public" against the State's "PUBLIC JANE Q": at least two words,
// and every one of them is in the State's name.
export function typedNameMatches(typed, stateName) {
  const mine = nameTokens(typed)
  const theirs = new Set(nameTokens(stateName))
  return mine.length >= 2 && mine.every(t => theirs.has(t))
}

const blank = (v) => String(v ?? '').trim() === ''
const typeOf = (row) => normKey(row?.license_type)
const needsBrokerage = (type) => type.includes('SALESPERSON') || type.includes('ASSOCIATE')

// Reads EVERY row the State returned for one number.
export function pickLicenseRow(rows) {
  const all = Array.isArray(rows) ? rows.filter(r => r && typeof r === 'object') : []
  if (all.length === 0) return { status: 'not_found', row: null }
  const people = all.filter(r => !blank(r.license_holder_name) && !typeOf(r).includes('OFFICE'))
  if (people.length === 0) return { status: 'office', row: null }
  const expiry = (r) => String(r.license_expiration_date || '')
  people.sort((a, b) => (
    expiry(a) === expiry(b)
      ? String(a.business_name || '').localeCompare(String(b.business_name || ''))
      : (expiry(a) < expiry(b) ? 1 : -1)
  ))
  const row = people[0]
  if (needsBrokerage(typeOf(row)) && blank(row.business_name)) return { status: 'no_brokerage', row: null }
  return { status: 'found', row }
}

export function snapshotFromRow(row) {
  const date = /^\d{4}-\d{2}-\d{2}/.exec(String(row?.license_expiration_date || ''))
  const text = (v) => String(v ?? '').trim()
  return {
    license_number: licenseKey(row?.license_number),
    holder_name: text(row?.license_holder_name),
    license_type: text(row?.license_type),
    business_name: text(row?.business_name),
    business_key: normKey(row?.business_name),
    business_city: text(row?.business_city),
    expires_on: date ? date[0] : null,
  }
}

export function licenseTypeLabel(stateType) {
  const t = normKey(stateType)
  if (t.includes('SALESPERSON')) return 'Licensed Real Estate Salesperson'
  if (t.includes('ASSOCIATE') && t.includes('BROKER')) return 'Licensed Associate Real Estate Broker'
  if (t.includes('BROKER')) return 'Licensed Real Estate Broker'
  return 'Licensed'
}

// One address, or null. The +tag is dropped, so jane+a@ and jane+b@ are the
// same mailbox. The domain is in punycode.
export function emailParts(address) {
  const s = String(address ?? '').trim().toLowerCase()
  const at = s.lastIndexOf('@')
  if (at < 1 || s.length > 254) return null
  let local = s.slice(0, at)
  const rawDomain = s.slice(at + 1)
  if (!/^[^\s@<>(),;:"\\/]+$/.test(local)) return null
  if (!rawDomain || /[\s@<>(),;:"\\/?#\[\]%]/.test(rawDomain)) return null
  local = local.split('+')[0]
  if (!local) return null
  let domain
  try { domain = new URL('http://' + rawDomain).hostname } catch { return null }
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) return null
  return { local, domain }
}

// Does the mailbox name carry this person's surname? See the contract for
// the rule; a wrong "yes" verifies the wrong agent at a real firm.
export function surnameInMailbox(local, typedName, stateName) {
  const state = nameTokens(stateName)
  const typed = nameTokens(typedName)
  const box = String(local ?? '').toUpperCase()
  const letters = box.replace(/[^A-Z]/g, '')
  const segments = box.split(/[._\-0-9]+/).map(x => x.replace(/[^A-Z]/g, '')).filter(Boolean)
  const candidates = [typed[typed.length - 1], state[0]]
    .filter(c => c && state.includes(c))
    .map(c => c.replace(/[^A-Z]/g, ''))
    .filter(Boolean)
  return candidates.some(c => (
    c.length >= 4 ? letters.includes(c) : (c === letters || segments.includes(c))
  ))
}

export function isReferralFirm(businessName) {
  return normKey(businessName).split(' ').includes('REFERRAL')
}

// Franchise-wide mail: an address here says "some office of this brand",
// not which firm. Treated like free mail.
export const FRANCHISE_DOMAINS = new Set([
  'kw.com', 'remax.net', 'remax.com', 'century21.com', 'bhhs.com', 'exprealty.com', 'coldwellbanker.com',
  'c21.com', 'era.com', 'weichert.com', 'kwrealty.com', 'exitrealty.com',
])

// snapshot: the shape of snapshotFromRow(). Whether the domain is on file
// for the firm is the database's answer, not this function's.
export function workEmailVerdict({ address, typedName, snapshot } = {}) {
  const parts = emailParts(address)
  if (!parts) return 'bad_email'
  if (FREE_MAIL.has(parts.domain) || FRANCHISE_DOMAINS.has(parts.domain)) return 'free_mail'
  if (normKey(snapshot?.license_type) === 'INDIVIDUAL BROKER') return 'individual_broker'
  if (isReferralFirm(snapshot?.business_name)) return 'referral'
  if (!surnameInMailbox(parts.local, typedName, snapshot?.holder_name)) return 'surname'
  return 'ok'
}

export function maskEmail(address) {
  const parts = emailParts(address)
  return parts ? parts.local[0] + '***@' + parts.domain : ''
}

export const REFUSE_REASONS = {
  not_on_list: "the license is not on the State's active list",
  name_mismatch: 'the name on the account does not match the license',
  other_person: 'this license belongs to another person',
  no_answer: 'we could not confirm you with your brokerage',
  owner_unconfirmed: 'we could not confirm that you own or manage the building',
}

export function proofLine(proof, firmName) {
  if (proof === 'work_email') return `Confirmed through an email address at ${String(firmName || 'the brokerage').trim()}.`
  if (proof === 'admin') return 'A person at Cuna checked this agent.'
  return ''
}

// stored: { holder_name, license_type, business_key }. rows: what the State
// lists for that number today. 'same' when any person row still says what
// was stored.
export function recheckCompare(stored, rows) {
  const people = (Array.isArray(rows) ? rows : [])
    .filter(r => r && !blank(r.license_holder_name) && !typeOf(r).includes('OFFICE'))
  if (people.length === 0) return 'missing'
  const same = people.some(r => (
    normKey(r.license_holder_name) === normKey(stored?.holder_name) &&
    typeOf(r) === normKey(stored?.license_type) &&
    normKey(r.business_name) === normKey(stored?.business_key)
  ))
  return same ? 'same' : 'changed'
}

// True when the State's file itself looks wrong (it shrank, or too many of
// our licenses vanished at once). Then nothing is recorded.
export function recheckSourceFault({ prevCount, count, checked, missing } = {}) {
  const prev = Number(prevCount) || 0
  if (prev > 0 && Number(count) < prev * 0.98) return true
  return Number(checked) >= 20 && Number(missing) > Number(checked) * 0.05
}
