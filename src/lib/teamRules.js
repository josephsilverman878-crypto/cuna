// Brokerage invitations, the principal broker role and listing agents: the
// pure rules. No network, no database, no React, no import.meta.env, so the
// file runs under plain Node (tests/team-invites.test.mjs, npm run test:team).
//
// The DATABASE decides everything here (70-brokerage-invites-colisting.sql).
// These rules only choose what a screen offers and what it says, so a
// button that would be refused is not drawn. Loosening one of them changes
// no permission.
//
// Words: the person who runs a team is stored as role 'owner' (script 46).
// On screen that is "Owner" until script 70 answers, then "Principal broker"
// when the State's record says they hold a broker license and "Team owner"
// when it does not (roleLabel). Everyone else is an "agent".

import { normKey } from './verifyRules.js'

export const MAX_LISTING_AGENTS = 3

// ---------------------------------------------------------------- 70 there?

// "Script 70 is not applied": PostgREST's own answer for a function it
// cannot find (PGRST202), or an answer that names the very function that
// was called (`fn`) as not found. Nothing else counts. In particular a
// Postgres 42883 from INSIDE a function that does exist (a helper it calls
// is gone, an operator does not exist) is a real failure, and is shown as
// one instead of quietly switching the feature off.
export function isMissingFunction(error, fn) {
  if (!error) return false
  if (error.code === 'PGRST202') return true
  const name = String(fn || '').trim()
  if (!/^[a-z0-9_]+$/.test(name)) return false
  const msg = String(error.message || '')
  return new RegExp(`(could not find the function|function) (public\\.)?${name}\\b[^]*?(in the schema cache|does not exist)`, 'i').test(msg)
}

export const MISSING_KEY = 'cuna_team70_missing'
export const MISSING_MINUTES = 10
export const NOT_APPLIED = { code: 'not_applied', message: 'This is not available yet.' }

// One caller for every function of script 70. `rpc(fn, args)` is the
// database call (supabase.rpc in the browser). The first answer of "no such
// function" is remembered: for this page load, and for ten minutes in this
// tab (`storage`, sessionStorage), every later call answers
// { missing: true } WITHOUT a request. Any call that works clears it.
// `key` is where the tab remembers it. Another script's functions get their
// own caller with their own key (src/lib/brokerages.js, script 72), so one
// script being absent never switches the other one's screens off.
// -> call(fn, args) -> { data, error, missing }
export function createTeamCaller(rpc, { storage = null, now = () => Date.now(), key = MISSING_KEY } = {}) {
  const memoryKey = typeof key === 'string' && key ? key : MISSING_KEY
  let missing = null   // null: not known yet
  const known = () => {
    if (missing !== null) return missing
    try {
      const at = Number(storage?.getItem(memoryKey))
      if (Number.isFinite(at) && at > 0 && now() - at >= 0 && now() - at < MISSING_MINUTES * 60 * 1000) { missing = true; return true }
    } catch { /* no storage: ask */ }
    return false
  }
  return async function call(fn, args) {
    if (known()) return { data: null, error: NOT_APPLIED, missing: true }
    let res
    try { res = await rpc(fn, args) } catch (err) { return { data: null, error: err || { message: 'failed' }, missing: false } }
    if (res?.error && isMissingFunction(res.error, fn)) {
      missing = true
      try { storage?.setItem(memoryKey, String(now())) } catch { /* fine */ }
      return { data: null, error: NOT_APPLIED, missing: true }
    }
    if (!res?.error) {
      missing = false
      try { storage?.removeItem(memoryKey) } catch { /* fine */ }
    }
    return { data: res?.error ? null : (res?.data ?? null), error: res?.error || null, missing: false }
  }
}

// ---------------------------------------------------------------- people

const isPoster = (p) => p?.role === 'poster'
export const isVerifiedPoster = (p) => isPoster(p) && p?.verified === true

export const isPrincipal = (member) => member?.role === 'owner' || member?.role === 'principal'

// What the person who runs a team is called.
//   before script 70 answers            'Owner' (the page as it always was)
//   with 70, and a broker license        'Principal broker'
//   with 70, and no broker license       'Team owner'
// "Principal broker" is a claim about a license, so it is made only when
// the database says this person's State record is a broker license.
export function roleLabel(member, { has70 = false } = {}) {
  if (!isPrincipal(member)) return 'Agent'
  if (!has70) return 'Owner'
  return holdsBrokerLicense(member) ? 'Principal broker' : 'Team owner'
}
// The same person inside a sentence: "principal broker" or "team owner".
export const ownerWord = (member, opts) => (roleLabel(member, opts) === 'Principal broker' ? 'principal broker' : 'team owner')

// Only the principal broker invites, and only once verified.
export function canInvite({ me, profile } = {}) {
  return isPrincipal(me) && isVerifiedPoster(profile)
}

// A full address, not the inviter's own. '' when fine, else what to say.
export function inviteEmailProblem(email, ownEmail) {
  const s = String(email || '').trim().toLowerCase()
  if (!s) return 'Enter their email address.'
  if (s.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) return 'Enter a full email address.'
  if (ownEmail && s === String(ownEmail).trim().toLowerCase()) return 'That is your own email.'
  return ''
}

// May this person say yes to an invitation? Never while unverified, never
// while on another team. { ok, reason }. The invitation itself verifies
// nobody.
export function canAcceptInvite({ profile, onTeam = false, invite } = {}) {
  if (!isPoster(profile)) return { ok: false, reason: 'Only an agent or owner account can join a brokerage.' }
  if (invite?.blocker === 'unverified' || !isVerifiedPoster(profile)) return { ok: false, reason: 'Get verified first. Then you can join.' }
  if (invite?.blocker === 'on_team' || onTeam) return { ok: false, reason: 'You already belong to a team. Leave it first.' }
  // The link was made for another email address: the team owner says first
  // whether this is the person they meant.
  if (invite?.blocker === 'needs_confirm') return { ok: false, reason: 'This link was sent to another email address. The team owner must confirm it is you.' }
  return { ok: true, reason: '' }
}

// A broker license, not a salesperson's and not an associate broker's.
// Only the State's own record counts (`license_source` 'state': LIMITED
// LIABILITY BROKER, INDIVIDUAL BROKER, ...). A type the person chose at
// sign-up never does. The database's own answer (member.broker_license,
// from team_broker_licence()) wins when present.
export function holdsBrokerLicense(member) {
  if (!member) return false
  if (typeof member.broker_license === 'boolean') return member.broker_license
  if (member.license_source !== 'state') return false
  const t = normKey(member.license_type)
  return t.includes('BROKER') && !t.includes('ASSOCIATE') && !t.includes('SALES')
}

// The principal broker may offer the role to a verified member who holds a
// broker license. { ok, reason }.
export function canOfferPrincipal({ me, member } = {}) {
  if (!isPrincipal(me)) return { ok: false, reason: 'Only the team owner can hand the role over.' }
  if (!member || isPrincipal(member) || member.user_id === me.user_id) return { ok: false, reason: '' }
  if (member.verified === false) return { ok: false, reason: 'They are not verified yet.' }
  if (!holdsBrokerLicense(member)) return { ok: false, reason: 'Only a member with a broker license can be the principal broker.' }
  return { ok: true, reason: '' }
}

// The principal broker removes agents; an agent can leave; the principal
// broker hands the role over before leaving.
export const canRemoveMember = ({ me, member } = {}) => isPrincipal(me) && Boolean(member) && !isPrincipal(member)
export const canLeave = ({ me } = {}) => Boolean(me) && !isPrincipal(me)

// ---------------------------------------------------------------- license, for information

export function memberLicenseLine(member) {
  const t = normKey(member?.license_type)
  if (!t) return ''
  let label = 'Licensed'
  if (t === 'OWNER') label = 'Owner'
  else if (t.includes('SALES')) label = 'Salesperson'
  else if (t.includes('ASSOCIATE')) label = 'Associate broker'
  else if (t.includes('BROKER')) label = 'Broker'
  return member.license_source === 'state' ? `${label} (State record)` : `${label} (as entered)`
}

const FIRM_FILLER = new Set(['LLC', 'INC', 'CORP', 'CORPORATION', 'CO', 'COMPANY', 'LTD', 'LP', 'LLP', 'PLLC', 'NY', 'NYC', 'THE', 'OF', 'AND', 'D', 'B', 'A', 'DBA'])
const firmWords = (name) => normKey(name).split(' ').filter(w => w && !FIRM_FILLER.has(w))

// Does the State's record for this member name this brokerage? Information
// only: it blocks nothing.
//   'match'    the same name, company endings (LLC, Inc, NY) aside
//   'differs'  the State names another firm
//   'unknown'  no State record to compare (not checked yet, or an owner)
export function stateBrokerageCheck(member, brokerageName) {
  const state = firmWords(member?.license_source === 'state' ? member?.state_business_name : '')
  const ours = firmWords(brokerageName)
  if (state.length === 0 || ours.length === 0) return 'unknown'
  const [short, long] = state.length <= ours.length ? [state, ours] : [ours, state]
  // The shorter name must open the longer one, word for word.
  return short.every((w, i) => long[i] === w) ? 'match' : 'differs'
}

// What the principal broker reads beside a member. '' for anyone else, and
// when there is nothing to flag.
export function stateBrokerageNote(member, brokerageName, { principal = false } = {}) {
  if (!principal) return ''
  const verdict = stateBrokerageCheck(member, brokerageName)
  if (verdict === 'match') return 'The State record names this brokerage.'
  if (verdict === 'differs') return `The State record names ${String(member.state_business_name).trim()}. For your information.`
  return ''
}

// ---------------------------------------------------------------- listing agents

// Who the poster may name on a listing: verified members of the poster's
// own brokerage, never the poster, never someone already named, three at
// most. `agents` are the rows already on the listing (pending or accepted).
export function canBeListingAgent({ posterId, candidate, posterBrokerageId, agents = [] } = {}) {
  if (!candidate || !posterId) return { ok: false, reason: '' }
  if (candidate.user_id === posterId) return { ok: false, reason: 'You are already on this listing.' }
  if (!posterBrokerageId || candidate.brokerage_id !== posterBrokerageId) return { ok: false, reason: 'Listing agents must be in your brokerage.' }
  if (candidate.verified !== true) return { ok: false, reason: 'That person is not verified yet.' }
  const open = agents.filter(a => a.status === 'pending' || a.status === 'accepted')
  if (open.some(a => a.agent_id === candidate.user_id)) return { ok: false, reason: 'Already named.' }
  if (open.length >= MAX_LISTING_AGENTS) return { ok: false, reason: `A listing can have up to ${MAX_LISTING_AGENTS} more listing agents.` }
  return { ok: true, reason: '' }
}

export const listingAgentsFull = (agents = []) =>
  agents.filter(a => a.status === 'pending' || a.status === 'accepted').length >= MAX_LISTING_AGENTS

// What the listing page may show: accepted rows only, never the poster
// twice, three at most. The database function already returns only these
// (listing_agents_public); this is the page's own second check.
export function shownListingAgents(rows, { listingId, posterId } = {}) {
  const seen = new Set()
  const out = []
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r?.agent_id || !r.name) continue
    if (r.status !== undefined && r.status !== 'accepted') continue
    if (listingId && r.listing_id && r.listing_id !== listingId) continue
    if (r.agent_id === posterId || seen.has(r.agent_id)) continue
    seen.add(r.agent_id)
    out.push({ agent_id: r.agent_id, name: String(r.name) })
    if (out.length === MAX_LISTING_AGENTS) break
  }
  return out
}


// The agent page: their own live homes, then the homes they are a listing
// agent on (no home twice). Contact on that page stays about their OWN
// homes; a request about a co-listed home goes to its poster, on its page.
export function withCoListings(own, co) {
  const mine = Array.isArray(own) ? own : []
  const ids = new Set(mine.map(l => l?.id))
  const extra = (Array.isArray(co) ? co : []).filter(l => l?.id && !ids.has(l.id) && (l.status === 'active' || l.status === 'in_contract'))
  return extra.length ? [...mine, ...extra] : mine
}

// ---------------------------------------------------------------- what is waiting

const EMPTY = { invites: [], principal_offers: [], listing_requests: [], listed_on: [] }
const list = (v) => (Array.isArray(v) ? v : [])

// my_team_requests() made safe to read: always the four lists.
export function cleanRequests(data) {
  if (!data || typeof data !== 'object') return EMPTY
  return {
    invites: list(data.invites),
    principal_offers: list(data.principal_offers),
    listing_requests: list(data.listing_requests),
    listed_on: list(data.listed_on),
  }
}

export const requestCount = (r) => {
  const c = cleanRequests(r)
  return c.invites.length + c.principal_offers.length + c.listing_requests.length
}

// One row per thing waiting, in the order a person should answer them.
// kind: 'invite' | 'principal' | 'listing'. `can` false means Accept is not
// offered and `why` says what to do first.
export function attentionItems(requests, { profile } = {}) {
  const r = cleanRequests(requests)
  const items = []
  for (const i of r.invites) {
    const verdict = canAcceptInvite({ profile, invite: i })
    items.push({
      kind: 'invite', key: 'invite:' + i.id, id: i.id,
      title: `${i.brokerage_name || 'A brokerage'} invited you. Join?`,
      sub: verdict.ok
        ? `${i.invited_by ? i.invited_by + ' invited you. ' : ''}The team owner can see and update your listings. Leads still come to you.`
        : verdict.reason,
      can: verdict.ok,
      needsVerify: i.blocker === 'unverified' || !isVerifiedPoster(profile),
    })
  }
  for (const o of r.principal_offers) {
    items.push({
      kind: 'principal', key: 'principal:' + o.id, id: o.id,
      title: `Become the principal broker of ${o.brokerage_name || 'your brokerage'}?`,
      sub: `${o.from_name || 'The team owner'} is handing the role to you. You will invite and remove agents and see every team listing. They become an agent.`,
      can: true, needsVerify: false,
    })
  }
  for (const l of r.listing_requests) {
    items.push({
      kind: 'listing', key: 'listing:' + l.listing_id, id: l.listing_id,
      title: `Be named as a listing agent on ${l.address || 'a listing'}?`,
      sub: `${l.poster_name || 'A teammate'} asked. Your name and license show on the listing. Requests still go to ${l.poster_name || 'the person who posted it'}.`,
      can: true, needsVerify: false,
    })
  }
  return items
}

// ---------------------------------------------------------------- the invite link

// The token, the link and where the token is kept: src/lib/inviteToken.js
// (no imports, so the app's first download can read a link without this file).
export {
  INVITE_PARAM, INVITE_KEY, INVITE_KEEP_DAYS, cleanInviteToken, inviteLink, inviteTokenFromHash, takeInviteFromLocation,
  keepInvite, keptInvite, forgetInvite, forgetAfterClaim,
} from './inviteToken.js'

// What the sign-up page says above the form for a link that is still open.
export function inviteNoteText(peek) {
  const name = String(peek?.brokerage_name || '').trim()
  if (!name) return ''
  return `${name} invited you to join on Cuna. Create your account and get verified, then accept on your Dashboard.`
}
