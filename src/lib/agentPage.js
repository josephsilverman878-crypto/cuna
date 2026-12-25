// The public agent page (/agent/:id, src/pages/AgentPage.jsx) and its link
// preview (api/_share.js): the pure rules both read. No network, no
// database, no build-time flag, so it loads in the browser, in an /api/
// function and in Node (tests/growth-agent-page.test.mjs).
//
// `agent` is one agent_public() row (46-wave4-broker-tools.sql): a verified
// poster's name, typed brokerage and license, bio, member_since and their
// active and past listings. `badge` is the State badge row (script 60, read in verify.js), State
// data, or null.
//
// Facts only, about the agent and their homes. Never an email address or a
// phone number: a renter reaches the agent through Cuna's own paths
// (Message, Request a tour on the listing page).

import { licenseTypeLabel } from './verifyRules.js'

export const LICENSE_TYPE_LABELS = {
  salesperson: 'Licensed real estate salesperson',
  associate_broker: 'Licensed associate real estate broker',
  broker: 'Licensed real estate broker',
  owner: 'Owner',
}

// New York State's public license search (the same page /admin opens). It
// is a search page, not a link to one record, so the words say "search".
export const NY_LICENSE_LOOKUP_URL = 'https://dos.ny.gov/licensing/eaccessny.html'

export const isOwner = (agent) => agent?.license_type === 'owner'

export function firstName(name) {
  const s = String(name || '').trim()
  return s ? s.split(/\s+/)[0] : ''
}

// The license facts the page shows. `verifyOn` is the browser's VERIFY_ON.
//   label   the license type in words (State data when there is a badge)
//   number  the full number the agent gave, or null. With verification on it
//           is never shown: renters see only the last four characters, from
//           the State badge (badgeLicenseLine in verifyCopy.js), as the
//           verification plan (docs/verification-plan.md) promises; the
//           badge row carries only that tail, on purpose. Owners have none.
//   lookup  true when the "check it yourself" link is shown: licensed people
//           only (never an owner), and with verification on only when there
//           is a badge.
export function licenseFacts(agent, badge, { verifyOn = false } = {}) {
  if (!agent) return null
  if (isOwner(agent) && !badge) return { label: LICENSE_TYPE_LABELS.owner, number: null, lookup: false }
  const label = badge ? licenseTypeLabel(badge.license_type) : (LICENSE_TYPE_LABELS[agent.license_type] || 'Licensed')
  const typed = String(agent.license_number || '').replace(/\s+/g, '')
  const plain = /^[A-Za-z0-9-]{4,20}$/.test(typed) ? typed : ''
  let number = null
  if (plain && !isOwner(agent) && !verifyOn) number = plain
  const lookup = verifyOn ? Boolean(badge) : !isOwner(agent)
  return { label, number, lookup }
}

// The brokerage line. With verification on, only the State's business name
// from the badge: a name the poster typed is never shown as a fact then.
export function brokerageName(agent, badge, { verifyOn = false } = {}) {
  if (badge?.brokerage_name) return String(badge.brokerage_name)
  if (verifyOn) return ''
  return String(agent?.brokerage_name || '').trim()
}

// The home a "Message" button on the agent page is about: their newest
// Active listing (agent_public sorts newest first), else the newest one in
// contract. null when nothing is live, and then the page offers no contact.
export function contactListing(agent) {
  const list = Array.isArray(agent?.active_listings) ? agent.active_listings : []
  return list.find(l => l?.status === 'active' && l?.id) || list.find(l => l?.id) || null
}

// "3 homes listed now · 4 rented · 1 sold on Cuna". Zeros are left out:
// with few listings a row of zeros reads worse than nothing. '' when all
// are zero.
export function trackRecordLine(agent) {
  const active = Array.isArray(agent?.active_listings) ? agent.active_listings.length : 0
  const past = Array.isArray(agent?.past_listings) ? agent.past_listings : []
  const rented = past.filter(l => l?.status === 'rented').length
  const sold = past.filter(l => l?.status === 'sold').length
  const parts = []
  if (active) parts.push(`${active} ${active === 1 ? 'Cuna' : 'Cunas'} now`)
  if (rented) parts.push(`${rented} rented`)
  if (sold) parts.push(`${sold} sold`)
  // "on Cuna" closes the line only when no part already says "Cuna", so the
  // word never means the place and the company in one line.
  return parts.length ? parts.join(' · ') + (active ? '' : ' on Cuna') : ''
}

// "Member since December 2026", from the account's creation date. '' when
// unknown. Written in New York time so the month never slips at midnight.
export function memberSince(value) {
  const t = value ? new Date(value) : null
  if (!t || Number.isNaN(t.getTime())) return ''
  return t.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'America/New_York' })
}
